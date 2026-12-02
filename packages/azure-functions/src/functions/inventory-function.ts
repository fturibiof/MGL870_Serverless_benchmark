import { HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import {
  listInventoryItems,
  getInventoryItemBySku,
  upsertInventoryItem,
} from "../adapters/cosmos-inventory-repository";
import type { InventoryItem } from "../shared/types";

/** GET /api/inventory */
export async function listInventory(
  _request: HttpRequest,
  _context: InvocationContext
): Promise<HttpResponseInit> {
  const items = await listInventoryItems();
  return { status: 200, jsonBody: items };
}

/** GET /api/inventory/{sku} */
export async function getInventory(
  request: HttpRequest,
  _context: InvocationContext
): Promise<HttpResponseInit> {
  const sku = request.params["sku"];
  if (!sku) return { status: 400, jsonBody: { error: "sku is required." } };

  const item = await getInventoryItemBySku(sku);
  if (!item) return { status: 404, jsonBody: { error: `SKU "${sku}" not found.` } };
  return { status: 200, jsonBody: item };
}

/** POST /api/inventory — single upsert */
export async function upsertInventory(
  request: HttpRequest,
  _context: InvocationContext
): Promise<HttpResponseInit> {
  const item = (await request.json()) as InventoryItem;
  if (!item.sku?.trim())
    return { status: 400, jsonBody: { error: "sku is required." } };
  if (!Number.isInteger(item.availableQuantity) || item.availableQuantity < 0)
    return { status: 400, jsonBody: { error: "availableQuantity must be a non-negative integer." } };
  if (!Number.isInteger(item.unitPrice) || item.unitPrice < 0)
    return { status: 400, jsonBody: { error: "unitPrice must be a non-negative integer (cents)." } };

  const saved = await upsertInventoryItem({ ...item, id: item.sku });
  return { status: 201, jsonBody: saved };
}

/** POST /api/inventory/seed — bulk upsert for benchmarking */
export async function seedInventory(
  request: HttpRequest,
  _context: InvocationContext
): Promise<HttpResponseInit> {
  const items = (await request.json()) as InventoryItem[];
  if (!Array.isArray(items) || items.length === 0)
    return { status: 400, jsonBody: { error: "Body must be a non-empty array." } };

  await Promise.all(items.map((item) => upsertInventoryItem({ ...item, id: item.sku })));
  return { status: 201, jsonBody: { seeded: items.length } };
}
