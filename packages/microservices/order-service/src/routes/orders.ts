import { Router, Request, Response } from "express";
import { v4 as uuidv4 } from "uuid";
import { pool } from "../db.js";
import { requestPayment } from "../payment-client.js";
import { requestShipment } from "../shipping-client.js";
import type { CreateOrderBody, OrderItem } from "../types.js";

export const ordersRouter = Router();

ordersRouter.post("/", async (req: Request, res: Response) => {
  const body = req.body as CreateOrderBody;

  // --- Validate ---
  if (!body.customerId?.trim()) {
    res.status(400).json({ error: "customerId is required." }); return;
  }
  if (!Array.isArray(body.items) || body.items.length === 0) {
    res.status(400).json({ error: "items must be a non-empty array." }); return;
  }
  for (const [i, item] of body.items.entries()) {
    if (!item.sku?.trim()) { res.status(400).json({ error: `Item ${i}: sku is required.` }); return; }
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      res.status(400).json({ error: `Item ${i}: quantity must be a positive integer.` }); return;
    }
  }
  if (!body.paymentInformation?.cardNumber) {
    res.status(400).json({ error: "paymentInformation.cardNumber is required." }); return;
  }

  // ── Phase 1: Reserve inventory & persist order (single DB transaction) ──
  const client = await pool.connect();
  let orderId: string;
  let totalAmount: number;
  let resolvedItems: OrderItem[];

  try {
    await client.query("BEGIN");

    resolvedItems = [];
    for (const input of body.items) {
      const inv = await client.query(
        "SELECT available_quantity, unit_price FROM inventory WHERE sku = $1 FOR UPDATE",
        [input.sku]
      );
      if (inv.rows.length === 0) {
        await client.query("ROLLBACK");
        res.status(422).json({ error: `SKU "${input.sku}" not found in inventory.` }); return;
      }
      const row = inv.rows[0] as { available_quantity: number; unit_price: number };
      if (row.available_quantity < input.quantity) {
        await client.query("ROLLBACK");
        res.status(422).json({ error: `Insufficient stock for "${input.sku}". Available: ${row.available_quantity}.` }); return;
      }
      resolvedItems.push({ sku: input.sku, quantity: input.quantity, unitPrice: row.unit_price });
      await client.query(
        "UPDATE inventory SET available_quantity = available_quantity - $1 WHERE sku = $2",
        [input.quantity, input.sku]
      );
    }

    totalAmount = resolvedItems.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
    orderId = uuidv4();

    await client.query(
      `INSERT INTO orders (id, customer_id, items, total_amount, status, shipping_address)
       VALUES ($1, $2, $3, $4, 'PENDING', $5)`,
      [orderId, body.customerId.trim(), JSON.stringify(resolvedItems), totalAmount,
       body.shippingAddress ? JSON.stringify(body.shippingAddress) : null]
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  // ── Phase 2: Call Payment Service (HTTP, no DB transaction) ──
  const paymentResult = await requestPayment(orderId, totalAmount, body.paymentInformation);

  if (!paymentResult.success) {
    // Compensate: restore inventory, mark order FAILED
    for (const item of resolvedItems) {
      await pool.query(
        "UPDATE inventory SET available_quantity = available_quantity + $1 WHERE sku = $2",
        [item.quantity, item.sku]
      );
    }
    await pool.query("UPDATE orders SET status = 'FAILED' WHERE id = $1", [orderId]);
    const failed = await pool.query(
      `SELECT id, customer_id AS "customerId", items, total_amount AS "totalAmount",
              status, shipping_address AS "shippingAddress", created_at AS "createdAt"
       FROM orders WHERE id = $1`, [orderId]
    );
    res.status(201).json({ ...failed.rows[0], failureReason: paymentResult.declineReason });
    return;
  }

  // ── Phase 3: Call Shipping Service (HTTP) ──
  const shipmentResult = await requestShipment(orderId, body.shippingAddress);

  if (!shipmentResult.success) {
    // Payment already captured — cannot reverse without a refund call (out of scope).
    // Mark order FAILED and surface the issue.
    await pool.query("UPDATE orders SET status = 'FAILED' WHERE id = $1", [orderId]);
    const failed = await pool.query(
      `SELECT id, customer_id AS "customerId", items, total_amount AS "totalAmount",
              status, shipping_address AS "shippingAddress", created_at AS "createdAt"
       FROM orders WHERE id = $1`, [orderId]
    );
    res.status(201).json({ ...failed.rows[0], failureReason: "Shipping service failed — payment was captured but not refunded." });
    return;
  }

  // ── Phase 4: Mark PROCESSED ──
  const result = await pool.query(
    `UPDATE orders SET status = 'PROCESSED' WHERE id = $1
     RETURNING id, customer_id AS "customerId", items, total_amount AS "totalAmount",
               status, shipping_address AS "shippingAddress", created_at AS "createdAt"`,
    [orderId]
  );

  console.log(JSON.stringify({ event: "OrderProcessed", orderId, paymentId: paymentResult.paymentId, shipmentId: shipmentResult.shipmentId }));
  res.status(201).json({ ...result.rows[0], paymentId: paymentResult.paymentId, shipmentId: shipmentResult.shipmentId });
});

ordersRouter.get("/:id", async (req: Request, res: Response) => {
  const result = await pool.query(
    `SELECT id, customer_id AS "customerId", items, total_amount AS "totalAmount",
            status, shipping_address AS "shippingAddress", created_at AS "createdAt"
     FROM orders WHERE id = $1`,
    [req.params["id"]]
  );
  if (result.rows.length === 0) { res.status(404).json({ error: "Order not found." }); return; }
  res.json(result.rows[0]);
});
