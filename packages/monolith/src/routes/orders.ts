import { Router, Request, Response } from "express";
import { v4 as uuidv4 } from "uuid";
import { pool } from "../db.js";
import { processPayment } from "../payment.js";
import type { CreateOrderBody, Order, OrderItem } from "../types.js";

export const ordersRouter = Router();

// ---------------------------------------------------------------------------
// POST /orders  —  Create order (inventory check → payment → persist)
// ---------------------------------------------------------------------------
ordersRouter.post("/", async (req: Request, res: Response) => {
  const body = req.body as CreateOrderBody;

  // --- Input validation ---
  if (!body.customerId || body.customerId.trim() === "") {
    res.status(400).json({ error: "customerId must not be empty." });
    return;
  }
  if (!Array.isArray(body.items) || body.items.length === 0) {
    res.status(400).json({ error: "An order must contain at least one item." });
    return;
  }
  for (const [i, item] of body.items.entries()) {
    if (!item.sku || item.sku.trim() === "") {
      res.status(400).json({ error: `Item ${i}: sku must not be empty.` });
      return;
    }
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      res.status(400).json({ error: `Item ${i}: quantity must be a positive integer.` });
      return;
    }
  }
  if (!body.paymentInformation?.cardNumber) {
    res.status(400).json({ error: "paymentInformation.cardNumber is required." });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // --- 1. Check inventory & resolve unit prices (lock rows to prevent oversell) ---
    const resolvedItems: OrderItem[] = [];

    for (const input of body.items) {
      const inv = await client.query(
        `SELECT available_quantity, unit_price
         FROM inventory
         WHERE sku = $1
         FOR UPDATE`,
        [input.sku]
      );

      if (inv.rows.length === 0) {
        await client.query("ROLLBACK");
        res.status(422).json({ error: `SKU "${input.sku}" does not exist in inventory.` });
        return;
      }

      const row = inv.rows[0] as { available_quantity: number; unit_price: number };

      if (row.available_quantity < input.quantity) {
        await client.query("ROLLBACK");
        res.status(422).json({
          error: `Insufficient stock for SKU "${input.sku}". Available: ${row.available_quantity}, requested: ${input.quantity}.`,
        });
        return;
      }

      resolvedItems.push({ sku: input.sku, quantity: input.quantity, unitPrice: row.unit_price });

      // Decrement stock (reserve)
      await client.query(
        `UPDATE inventory SET available_quantity = available_quantity - $1 WHERE sku = $2`,
        [input.quantity, input.sku]
      );
    }

    // --- 2. Compute total ---
    const totalAmount = resolvedItems.reduce(
      (sum, item) => sum + item.quantity * item.unitPrice,
      0
    );

    // --- 3. Persist order as PENDING ---
    const orderId = uuidv4();
    await client.query(
      `INSERT INTO orders (id, customer_id, items, total_amount, status, shipping_address)
       VALUES ($1, $2, $3, $4, 'PENDING', $5)`,
      [
        orderId,
        body.customerId.trim(),
        JSON.stringify(resolvedItems),
        totalAmount,
        body.shippingAddress ? JSON.stringify(body.shippingAddress) : null,
      ]
    );

    // --- 4. Process payment (simulated gateway call) ---
    const paymentResult = await processPayment(body.paymentInformation, totalAmount);
    const orderStatus: "PROCESSED" | "FAILED" = paymentResult.success ? "PROCESSED" : "FAILED";

    // --- 5. Record payment ---
    const cardLast4 = body.paymentInformation.cardNumber.replace(/\s+/g, "").slice(-4);
    await client.query(
      `INSERT INTO payments (id, order_id, card_last4, amount, status, decline_reason)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        uuidv4(),
        orderId,
        cardLast4,
        totalAmount,
        paymentResult.success ? "APPROVED" : "DECLINED",
        paymentResult.declineReason ?? null,
      ]
    );

    // --- 6. Update order status ---
    const finalRow = await client.query<Order>(
      `UPDATE orders SET status = $1 WHERE id = $2
       RETURNING id,
                 customer_id      AS "customerId",
                 items,
                 total_amount     AS "totalAmount",
                 status,
                 shipping_address AS "shippingAddress",
                 created_at       AS "createdAt"`,
      [orderStatus, orderId]
    );

    // --- 7. If payment failed, restore inventory ---
    if (!paymentResult.success) {
      for (const item of resolvedItems) {
        await client.query(
          `UPDATE inventory SET available_quantity = available_quantity + $1 WHERE sku = $2`,
          [item.quantity, item.sku]
        );
      }
    }

    await client.query("COMMIT");

    // Log domain event in-process (monolith equivalent of SQS publish)
    console.log(
      JSON.stringify({
        event: orderStatus === "PROCESSED" ? "OrderProcessed" : "OrderFailed",
        orderId,
        customerId: body.customerId,
        totalAmount,
        declineReason: paymentResult.declineReason,
      })
    );

    res.status(201).json(finalRow.rows[0]);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
});

// ---------------------------------------------------------------------------
// GET /orders/:id  —  Retrieve order by id (includes payment info)
// ---------------------------------------------------------------------------
ordersRouter.get("/:id", async (req: Request, res: Response) => {
  const result = await pool.query(
    `SELECT
       o.id,
       o.customer_id      AS "customerId",
       o.items,
       o.total_amount     AS "totalAmount",
       o.status,
       o.shipping_address AS "shippingAddress",
       o.created_at       AS "createdAt",
       json_build_object(
         'cardLast4',     p.card_last4,
         'amount',        p.amount,
         'status',        p.status,
         'declineReason', p.decline_reason,
         'createdAt',     p.created_at
       ) AS "payment"
     FROM orders o
     LEFT JOIN payments p ON p.order_id = o.id
     WHERE o.id = $1`,
    [req.params["id"]]
  );

  if (result.rows.length === 0) {
    res.status(404).json({ error: "Order not found." });
    return;
  }

  res.json(result.rows[0]);
});
