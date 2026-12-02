/**
 * DynamoDB adapter for the Inventory table.
 *
 * Key design: inventory reservation uses a CONDITIONAL UpdateItem so that
 * two concurrent Lambda invocations cannot both reserve the same stock
 * (DynamoDB item-level atomicity, no row-level locks needed).
 *
 * For multi-SKU orders, TransactWriteItems is used so ALL decrements
 * succeed or ALL fail atomically (up to 100 items per transaction).
 */
import { DynamoDBClient, TransactWriteItemsCommand } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  ScanCommand,
  TransactWriteCommand,
} from "@aws-sdk/lib-dynamodb";
import type { InventoryItem, OrderItemInput, OrderItem } from "../shared/types.js";

const TABLE_NAME = process.env["INVENTORY_TABLE"]!;

const dynamo = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export async function getInventoryItem(sku: string): Promise<InventoryItem | null> {
  const r = await dynamo.send(new GetCommand({ TableName: TABLE_NAME, Key: { sku } }));
  return r.Item ? (r.Item as InventoryItem) : null;
}

export async function listInventory(): Promise<InventoryItem[]> {
  // Scan is fine for a small benchmark inventory table.
  const r = await dynamo.send(new ScanCommand({ TableName: TABLE_NAME }));
  return (r.Items ?? []) as InventoryItem[];
}

export async function upsertInventoryItem(item: InventoryItem): Promise<InventoryItem> {
  await dynamo.send(new PutCommand({ TableName: TABLE_NAME, Item: item }));
  return item;
}

/**
 * Atomically checks stock levels and decrements quantities for every item
 * in the order using a DynamoDB TransactWrite.
 *
 * Returns the resolved items (with unitPrice from the inventory table)
 * or throws an error describing which SKU caused the failure.
 *
 * Throws:
 *  - { code: "NOT_FOUND",   sku }  — SKU missing from inventory
 *  - { code: "OUT_OF_STOCK", sku } — insufficient quantity
 *  - Any DynamoDB error (e.g. TransactionCanceledException)
 */
export async function reserveInventory(
  inputs: OrderItemInput[]
): Promise<{ resolvedItems: OrderItem[] }> {
  // Step 1: Read all items to validate existence and get unit prices.
  // (Cannot do conditional GET + decrement in one TransactWrite round-trip
  //  for reads and writes together without TransactGet — see NOTE below.)
  const fetched = await Promise.all(
    inputs.map(async (input) => {
      const item = await getInventoryItem(input.sku);
      return { input, item };
    })
  );

  for (const { input, item } of fetched) {
    if (!item) throw { code: "NOT_FOUND", sku: input.sku };
    if (item.availableQuantity < input.quantity)
      throw { code: "OUT_OF_STOCK", sku: input.sku, available: item.availableQuantity };
  }

  // Step 2: Atomically decrement all quantities with a conditional TransactWrite.
  // The condition re-checks stock at write time, guarding against concurrent requests
  // that passed Step 1 simultaneously.
  await dynamo.send(
    new TransactWriteCommand({
      TransactItems: fetched.map(({ input }) => ({
        Update: {
          TableName: TABLE_NAME,
          Key: { sku: input.sku },
          UpdateExpression: "SET availableQuantity = availableQuantity - :qty",
          ConditionExpression: "availableQuantity >= :qty",
          ExpressionAttributeValues: { ":qty": input.quantity },
        },
      })),
    })
  );

  const resolvedItems: OrderItem[] = fetched.map(({ input, item }) => ({
    sku: input.sku,
    quantity: input.quantity,
    unitPrice: item!.unitPrice,
  }));

  return { resolvedItems };
}

/**
 * Restores (adds back) quantities — called as a compensating action when
 * payment fails after inventory was already reserved.
 */
export async function restoreInventory(items: OrderItem[]): Promise<void> {
  if (items.length === 0) return;
  await dynamo.send(
    new TransactWriteCommand({
      TransactItems: items.map((item) => ({
        Update: {
          TableName: TABLE_NAME,
          Key: { sku: item.sku },
          UpdateExpression: "SET availableQuantity = availableQuantity + :qty",
          ExpressionAttributeValues: { ":qty": item.quantity },
        },
      })),
    })
  );
}
