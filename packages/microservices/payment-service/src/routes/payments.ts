import { Router, Request, Response } from "express";
import { v4 as uuidv4 } from "uuid";
import { pool } from "../db.js";
import { simulateGateway } from "../simulator.js";
import type { ChargeRequest } from "../types.js";

export const paymentsRouter = Router();

// POST /payments — called by order-service
paymentsRouter.post("/", async (req: Request, res: Response) => {
  const body = req.body as ChargeRequest;

  if (!body.orderId || !body.amount || !body.paymentInformation) {
    res.status(400).json({ error: "orderId, amount and paymentInformation are required." }); return;
  }

  const gateway = await simulateGateway(body.paymentInformation, body.amount);
  const id = uuidv4();
  const cardLast4 = body.paymentInformation.cardNumber.replace(/\s+/g, "").slice(-4);
  const status = gateway.approved ? "APPROVED" : "DECLINED";

  await pool.query(
    `INSERT INTO payments (id, order_id, card_last4, amount, status, decline_reason)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [id, body.orderId, cardLast4, body.amount, status, gateway.declineReason ?? null]
  );

  res.status(gateway.approved ? 200 : 402).json({
    id,
    orderId: body.orderId,
    cardLast4,
    amount: body.amount,
    status,
    declineReason: gateway.declineReason,
  });
});

// GET /payments/:orderId — lookup payment record for an order
paymentsRouter.get("/:orderId", async (req: Request, res: Response) => {
  const r = await pool.query(
    `SELECT id, order_id AS "orderId", card_last4 AS "cardLast4", amount, status,
            decline_reason AS "declineReason", created_at AS "createdAt"
     FROM payments WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [req.params["orderId"]]
  );
  if (r.rows.length === 0) { res.status(404).json({ error: "Payment not found." }); return; }
  res.json(r.rows[0]);
});
