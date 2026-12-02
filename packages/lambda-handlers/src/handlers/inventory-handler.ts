/**
 * Inventory Lambda handler — exposed via API Gateway HTTP API.
 *
 * Routes handled (determined by event.routeKey):
 *   GET  /inventory          → list all SKUs
 *   GET  /inventory/{sku}    → get one SKU
 *   POST /inventory          → upsert a SKU
 *   POST /inventory/seed     → bulk-seed SKUs for benchmarking
 */
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from "aws-lambda";
import {
  getInventoryItem,
  listInventory,
  upsertInventoryItem,
} from "../adapters/dynamo-inventory-repository.js";
import { ok, err } from "../shared/response.js";
import type { InventoryItem } from "../shared/types.js";

export async function handler(
  event: APIGatewayProxyEventV2
): Promise<APIGatewayProxyResultV2> {
  const routeKey = event.routeKey; // e.g. "GET /inventory/{sku}"
  const sku = event.pathParameters?.["sku"];

  try {
    // GET /inventory
    if (routeKey === "GET /inventory") {
      const items = await listInventory();
      return ok(items);
    }

    // GET /inventory/{sku}
    if (routeKey === "GET /inventory/{sku}") {
      if (!sku) return err("sku path parameter is required.", 400);
      const item = await getInventoryItem(sku);
      if (!item) return err(`SKU "${sku}" not found.`, 404);
      return ok(item);
    }

    // POST /inventory/seed — bulk upsert
    if (routeKey === "POST /inventory/seed") {
      const body = parseBody<InventoryItem[]>(event.body);
      if (!Array.isArray(body) || body.length === 0)
        return err("Body must be a non-empty array of inventory items.", 400);

      await Promise.all(body.map(upsertInventoryItem));
      return ok({ seeded: body.length }, 201);
    }

    // POST /inventory — single upsert
    if (routeKey === "POST /inventory") {
      const item = parseBody<InventoryItem>(event.body);
      if (!item.sku?.trim()) return err("sku is required.", 400);
      if (!Number.isInteger(item.availableQuantity) || item.availableQuantity < 0)
        return err("availableQuantity must be a non-negative integer.", 400);
      if (!Number.isInteger(item.unitPrice) || item.unitPrice < 0)
        return err("unitPrice must be a non-negative integer (cents).", 400);

      const saved = await upsertInventoryItem(item);
      return ok(saved, 201);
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
