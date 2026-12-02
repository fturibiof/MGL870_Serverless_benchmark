import { HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import { v4 as uuidv4 } from "uuid";
import { saveOrder, getOrderById } from "../adapters/cosmos-order-repository";
import { reserveInventory, restoreInventory } from "../adapters/cosmos-inventory-repository";
import { publishOrderEvent } from "../adapters/azure-queue-publisher";
import { processPayment } from "./payment-function";
import type { CreateOrderInput, Order } from "../shared/types";

/** POST /api/orders */
export async function createOrder(
  request: HttpRequest,
  _context: InvocationContext
): Promise<HttpResponseInit> {
  let input: CreateOrderInput;
  try {
    input = (await request.json()) as CreateOrderInput;
  } catch {
    return { status: 400, jsonBody: { error: "Invalid JSON body." } };
  }

  // --- Validate ---
  if (!input.customerId?.trim())
    return { status: 400, jsonBody: { error: "customerId is required." } };
  if (!Array.isArray(input.items) || input.items.length === 0)
    return { status: 400, jsonBody: { error: "items must be a non-empty array." } };
  for (const [i, item] of input.items.entries()) {
    if (!item.sku?.trim())
      return { status: 400, jsonBody: { error: `Item ${i}: sku is required.` } };
    if (!Number.isInteger(item.quantity) || item.quantity <= 0)
      return { status: 400, jsonBody: { error: `Item ${i}: quantity must be a positive integer.` } };
  }
  if (!input.paymentInformation?.cardNumber)
    return { status: 400, jsonBody: { error: "paymentInformation.cardNumber is required." } };

  // --- Step 1: Reserve inventory (ETag-based optimistic concurrency in Cosmos DB) ---
  let resolvedItems;
  try {
    ({ resolvedItems } = await reserveInventory(input.items));
  } catch (e: unknown) {
    const ex = e as { code?: string; sku?: string; available?: number };
    if (ex.code === "NOT_FOUND")
      return { status: 422, jsonBody: { error: `SKU "${ex.sku}" not found in inventory.` } };
    if (ex.code === "OUT_OF_STOCK")
      return { status: 422, jsonBody: { error: `Insufficient stock for "${ex.sku}". Available: ${ex.available}.` } };
    throw e;
  }

  const totalAmount = resolvedItems.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
  const orderId = uuidv4();
  const createdAt = new Date().toISOString();

  // --- Step 2: Persist order as PENDING ---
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

  // --- Step 3: Process payment (direct in-process call — same Function App) ---
  const paymentResult = await processPayment({
    orderId,
    amount: totalAmount,
    paymentInformation: input.paymentInformation,
  });

  if (paymentResult.status === "DECLINED") {
    // Compensation: restore inventory, mark FAILED
    await restoreInventory(resolvedItems);
    const failedOrder: Order = { ...order, status: "FAILED" };
    await saveOrder(failedOrder);
    await publishOrderEvent("OrderFailed", failedOrder);
    return {
      status: 201,
      jsonBody: { ...failedOrder, failureReason: paymentResult.declineReason },
    };
  }

  // --- Step 4: Finalise ---
  const processedOrder: Order = { ...order, status: "PROCESSED" };
  await saveOrder(processedOrder);
  await publishOrderEvent("OrderProcessed", processedOrder);

  return {
    status: 201,
    jsonBody: { ...processedOrder, paymentId: paymentResult.id },
  };
}

/** GET /api/orders/{id} */
export async function getOrder(
  request: HttpRequest,
  _context: InvocationContext
): Promise<HttpResponseInit> {
  const id = request.params["id"];
  if (!id) return { status: 400, jsonBody: { error: "id is required." } };

  const order = await getOrderById(id);
  if (!order) return { status: 404, jsonBody: { error: "Order not found." } };
  return { status: 200, jsonBody: order };
}
