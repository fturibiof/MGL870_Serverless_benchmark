/**
 * Order Lambda handler — exposed via API Gateway HTTP API.
 *
 * Routes handled:
 *   POST /orders          → create an order
 *   GET  /orders/{id}     → retrieve an order
 *
 * Order creation flow:
 *   1. Validate input
 *   2. Reserve inventory  (DynamoDB TransactWrite — atomic, conditional)
 *   3. Persist order      (DynamoDB PutItem — status: PENDING)
 *   4. Invoke Payment Lambda  (Lambda.invoke — synchronous)
 *   5a. Payment DECLINED  → restore inventory (compensating write), mark FAILED
 *   5b. Payment APPROVED  → mark PROCESSED, publish SQS event
 */
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from "aws-lambda";
import { v4 as uuidv4 } from "uuid";
import { saveOrder, getOrderById } from "../adapters/dynamo-order-repository.js";
import { reserveInventory, restoreInventory } from "../adapters/dynamo-inventory-repository.js";
import { invokePaymentLambda } from "../adapters/lambda-payment-client.js";
import { publishOrderEvent } from "../adapters/sqs-event-publisher.js";
import { ok, err } from "../shared/response.js";
import type { CreateOrderInput, Order } from "../shared/types.js";

export async function handler(
  event: APIGatewayProxyEventV2
): Promise<APIGatewayProxyResultV2> {
  const routeKey = event.routeKey;

  try {
    // ── GET /orders/{id} ────────────────────────────────────────────────────
    if (routeKey === "GET /orders/{id}") {
      const id = event.pathParameters?.["id"];
      if (!id) return err("id path parameter is required.", 400);
      const order = await getOrderById(id);
      if (!order) return err("Order not found.", 404);
      return ok(order);
    }

    // ── POST /orders ─────────────────────────────────────────────────────────
    if (routeKey === "POST /orders") {
      const input = parseBody<CreateOrderInput>(event.body);

      // --- Validate ---
      if (!input.customerId?.trim())
        return err("customerId is required.", 400);
      if (!Array.isArray(input.items) || input.items.length === 0)
        return err("items must be a non-empty array.", 400);
      for (const [i, item] of input.items.entries()) {
        if (!item.sku?.trim()) return err(`Item ${i}: sku is required.`, 400);
        if (!Number.isInteger(item.quantity) || item.quantity <= 0)
          return err(`Item ${i}: quantity must be a positive integer.`, 400);
      }
      if (!input.paymentInformation?.cardNumber)
        return err("paymentInformation.cardNumber is required.", 400);

      // --- Step 2: Reserve inventory (atomic DynamoDB TransactWrite) ---
      let resolvedItems;
      try {
        ({ resolvedItems } = await reserveInventory(input.items));
      } catch (e: unknown) {
        const ex = e as { code?: string; sku?: string; available?: number };
        if (ex.code === "NOT_FOUND")
          return err(`SKU "${ex.sku}" not found in inventory.`, 422);
        if (ex.code === "OUT_OF_STOCK")
          return err(`Insufficient stock for "${ex.sku}". Available: ${ex.available}.`, 422);
        throw e;
      }

      const totalAmount = resolvedItems.reduce(
        (s, i) => s + i.quantity * i.unitPrice,
        0
      );
      const orderId = uuidv4();
      const createdAt = new Date().toISOString();

      // --- Step 3: Persist order as PENDING ---
      const order: Order = {
        id: orderId,
        customerId: input.customerId.trim(),
        items: resolvedItems,
        totalAmount,
        status: "PENDING",
        shippingAddress: input.shippingAddress,
        createdAt,
      };
      await saveOrder(order);

      // --- Step 4: Invoke Payment Lambda (Lambda-to-Lambda, synchronous) ---
      const paymentResult = await invokePaymentLambda({
        orderId,
        amount: totalAmount,
        paymentInformation: input.paymentInformation,
      });

      if (paymentResult.status === "DECLINED") {
        // --- Step 5a: Payment declined — compensate ---
        await restoreInventory(resolvedItems);
        const failedOrder: Order = { ...order, status: "FAILED" };
        await saveOrder(failedOrder);
        await publishOrderEvent("OrderFailed", failedOrder);
        return ok({ ...failedOrder, failureReason: paymentResult.declineReason }, 201);
      }

      // --- Step 5b: Payment approved — finalise ---
      const processedOrder: Order = { ...order, status: "PROCESSED" };
      await saveOrder(processedOrder);
      await publishOrderEvent("OrderProcessed", processedOrder);

      return ok({ ...processedOrder, paymentId: paymentResult.id }, 201);
    }

    return err(`Route not found: ${routeKey}`, 404);
  } catch (e) {
    console.error(e);
    return err("Internal server error.", 500);
  }
}

function parseBody<T>(raw: string | undefined): T {
  if (!raw) throw new Error("Missing request body.");
  return JSON.parse(raw) as T;
}
