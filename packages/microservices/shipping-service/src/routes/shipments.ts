import { Router, Request, Response } from "express";
import { v4 as uuidv4 } from "uuid";
import { pool } from "../db.js";
import type { CreateShipmentBody } from "../types.js";

export const shipmentsRouter = Router();

// POST /shipments — called by order-service after payment succeeds
shipmentsRouter.post("/", async (req: Request, res: Response) => {
  const body = req.body as CreateShipmentBody;

  if (!body.orderId) {
    res.status(400).json({ error: "orderId is required." }); return;
  }

  const id = uuidv4();
  const r = await pool.query(
    `INSERT INTO shipments (id, order_id, shipping_address, status)
     VALUES ($1, $2, $3, 'SCHEDULED')
     RETURNING id, order_id AS "orderId", shipping_address AS "shippingAddress", status, created_at AS "createdAt"`,
    [id, body.orderId, body.shippingAddress ? JSON.stringify(body.shippingAddress) : null]
  );

  res.status(201).json(r.rows[0]);
});

// GET /shipments/:orderId
shipmentsRouter.get("/:orderId", async (req: Request, res: Response) => {
  const r = await pool.query(
    `SELECT id, order_id AS "orderId", shipping_address AS "shippingAddress", status, created_at AS "createdAt"
     FROM shipments WHERE order_id = $1`,
    [req.params["orderId"]]
  );
  if (r.rows.length === 0) { res.status(404).json({ error: "Shipment not found." }); return; }
  res.json(r.rows[0]);
});
