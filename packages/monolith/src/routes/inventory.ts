import { Router, Request, Response } from "express";
import { pool } from "../db.js";
import type { InventoryItem } from "../types.js";

export const inventoryRouter = Router();

// ---------------------------------------------------------------------------
// GET /inventory  —  List all SKUs
// ---------------------------------------------------------------------------
inventoryRouter.get("/", async (_req: Request, res: Response) => {
  const result = await pool.query<InventoryItem>(
    `SELECT sku, available_quantity AS "availableQuantity", unit_price AS "unitPrice"
     FROM inventory
     ORDER BY sku`
  );
  res.json(result.rows);
});

// ---------------------------------------------------------------------------
// GET /inventory/:sku  —  Get a single SKU
// ---------------------------------------------------------------------------
inventoryRouter.get("/:sku", async (req: Request, res: Response) => {
  const result = await pool.query<InventoryItem>(
    `SELECT sku, available_quantity AS "availableQuantity", unit_price AS "unitPrice"
     FROM inventory WHERE sku = $1`,
    [req.params["sku"]]
  );
  if (result.rows.length === 0) {
    res.status(404).json({ error: "SKU not found." });
    return;
  }
  res.json(result.rows[0]);
});

// ---------------------------------------------------------------------------
// POST /inventory  —  Upsert a single SKU
// Body: { sku, availableQuantity, unitPrice }
// ---------------------------------------------------------------------------
inventoryRouter.post("/", async (req: Request, res: Response) => {
  const { sku, availableQuantity, unitPrice } = req.body as InventoryItem;

  if (!sku || sku.trim() === "") {
    res.status(400).json({ error: "sku must not be empty." });
    return;
  }
  if (!Number.isInteger(availableQuantity) || availableQuantity < 0) {
    res.status(400).json({ error: "availableQuantity must be a non-negative integer." });
    return;
  }
  if (!Number.isInteger(unitPrice) || unitPrice < 0) {
    res.status(400).json({ error: "unitPrice must be a non-negative integer (cents)." });
    return;
  }

  const result = await pool.query<InventoryItem>(
    `INSERT INTO inventory (sku, available_quantity, unit_price)
     VALUES ($1, $2, $3)
     ON CONFLICT (sku) DO UPDATE
       SET available_quantity = EXCLUDED.available_quantity,
           unit_price         = EXCLUDED.unit_price
     RETURNING sku, available_quantity AS "availableQuantity", unit_price AS "unitPrice"`,
    [sku.trim(), availableQuantity, unitPrice]
  );
  res.status(201).json(result.rows[0]);
});

// ---------------------------------------------------------------------------
// POST /inventory/seed  —  Bulk-seed SKUs for benchmarking
// Body: array of { sku, availableQuantity, unitPrice }
// ---------------------------------------------------------------------------
inventoryRouter.post("/seed", async (req: Request, res: Response) => {
  const items = req.body as InventoryItem[];

  if (!Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: "Body must be a non-empty array of inventory items." });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const item of items) {
      await client.query(
        `INSERT INTO inventory (sku, available_quantity, unit_price)
         VALUES ($1, $2, $3)
         ON CONFLICT (sku) DO UPDATE
           SET available_quantity = EXCLUDED.available_quantity,
               unit_price         = EXCLUDED.unit_price`,
        [item.sku, item.availableQuantity, item.unitPrice]
      );
    }
    await client.query("COMMIT");
    res.status(201).json({ seeded: items.length });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
});
