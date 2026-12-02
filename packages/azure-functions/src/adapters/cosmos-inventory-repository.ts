/**
 * Cosmos DB adapter for the Inventory container.
 *
 * Concurrency note:
 * Unlike DynamoDB's TransactWriteItems (which atomically updates multiple
 * items across different partition keys), Cosmos DB transactional batches
 * only work WITHIN a single partition. Since each SKU is its own partition
 * (/sku is the partition key), multi-SKU reservations are done sequentially
 * with ETag-based optimistic concurrency on each item.
 *
 * Under heavy concurrent load on the same SKU:
 * - Multiple function instances may read the same ETag simultaneously
 * - Only the first to write succeeds (412 Precondition Failed for the rest)
 * - We treat a 412 as "out of stock" (conservative — could retry instead)
 *
 * This is a real architectural difference vs DynamoDB and worth measuring.
 */
import { getDatabase } from "./cosmos-client";
import type { InventoryItem, OrderItem, OrderItemInput } from "../shared/types";

function container() {
  return getDatabase().container("inventory");
}

export async function getInventoryItemBySku(sku: string): Promise<InventoryItem | null> {
  const { resource } = await container().item(sku, sku).read<InventoryItem>();
  return resource ?? null;
}

export async function listInventoryItems(): Promise<InventoryItem[]> {
  const { resources } = await container().items
    .query("SELECT * FROM c ORDER BY c.sku")
    .fetchAll();
  return resources as InventoryItem[];
}

export async function upsertInventoryItem(item: InventoryItem): Promise<InventoryItem> {
  const doc = { ...item, id: item.sku }; // Cosmos requires "id"
  await container().items.upsert(doc);
  return doc;
}

export async function reserveInventory(
  inputs: OrderItemInput[]
): Promise<{ resolvedItems: OrderItem[] }> {
  const resolvedItems: OrderItem[] = [];

  // Step 1: Read all items and validate stock (before attempting any writes)
  const reads: Array<{ input: OrderItemInput; item: InventoryItem; etag: string }> = [];

  for (const input of inputs) {
    const response = await container().item(input.sku, input.sku).read<InventoryItem>();
    if (!response.resource) throw { code: "NOT_FOUND", sku: input.sku };
    if (response.resource.availableQuantity < input.quantity) {
      throw { code: "OUT_OF_STOCK", sku: input.sku, available: response.resource.availableQuantity };
    }
    reads.push({ input, item: response.resource, etag: response.etag! });
    resolvedItems.push({ sku: input.sku, quantity: input.quantity, unitPrice: response.resource.unitPrice });
  }

  // Step 2: Conditionally decrement each item using ETag (optimistic concurrency)
  for (const { input, item, etag } of reads) {
    const updated: InventoryItem = { ...item, availableQuantity: item.availableQuantity - input.quantity };
    try {
      await container().item(input.sku, input.sku).replace(updated, {
        accessCondition: { type: "IfMatch", condition: etag },
      });
    } catch (err: unknown) {
      const e = err as { code?: number };
      if (e.code === 412) {
        // Another invocation modified this item between our read and write
        throw { code: "OUT_OF_STOCK", sku: input.sku, available: 0 };
      }
      throw err;
    }
  }

  return { resolvedItems };
}

export async function restoreInventory(items: OrderItem[]): Promise<void> {
  for (const item of items) {
    const { resource } = await container().item(item.sku, item.sku).read<InventoryItem>();
    if (resource) {
      await container().item(item.sku, item.sku).replace({
        ...resource,
        availableQuantity: resource.availableQuantity + item.quantity,
      });
    }
  }
}
