import { Router, Request, Response } from "express";
import { pool } from "../db.js";
import type { InventoryItem } from "../types.js";

export const inventoryRouter = Router();

inventoryRouter.get("/", async (_req, res: Response) => {
  const r = await pool.query(
    `SELECT sku, available_quantity AS "availableQuantity", unit_price AS "unitPrice" FROM inventory ORDER BY sku`
  );
  res.json(r.rows);
});

inventoryRouter.get("/:sku", async (req: Request, res: Response) => {
  const r = await pool.query(
    `SELECT sku, available_quantity AS "availableQuantity", unit_price AS "unitPrice" FROM inventory WHERE sku = $1`,
    [req.params["sku"]]
  );
  if (r.rows.length === 0) { res.status(404).json({ error: "SKU not found." }); return; }
  res.json(r.rows[0]);
});

inventoryRouter.post("/", async (req: Request, res: Response) => {
  const { sku, availableQuantity, unitPrice } = req.body as InventoryItem;
  const r = await pool.query(
    `INSERT INTO inventory (sku, available_quantity, unit_price) VALUES ($1, $2, $3)
     ON CONFLICT (sku) DO UPDATE SET available_quantity = EXCLUDED.available_quantity, unit_price = EXCLUDED.unit_price
     RETURNING sku, available_quantity AS "availableQuantity", unit_price AS "unitPrice"`,
    [sku, availableQuantity, unitPrice]
  );
  res.status(201).json(r.rows[0]);
});

inventoryRouter.post("/seed", async (req: Request, res: Response) => {
  const items = req.body as InventoryItem[];
  if (!Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: "Body must be a non-empty array." }); return;
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const item of items) {
      await client.query(
        `INSERT INTO inventory (sku, available_quantity, unit_price) VALUES ($1, $2, $3)
         ON CONFLICT (sku) DO UPDATE SET available_quantity = EXCLUDED.available_quantity, unit_price = EXCLUDED.unit_price`,
        [item.sku, item.availableQuantity, item.unitPrice]
      );
    }
    await client.query("COMMIT");
    res.status(201).json({ seeded: items.length });
  } catch (err) {
    await client.query("ROLLBACK"); throw err;
  } finally {
    client.release();
  }
});
