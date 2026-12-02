import { getDatabase } from "./cosmos-client";
import type { Order } from "../shared/types";

function container() {
  return getDatabase().container("orders");
}

export async function saveOrder(order: Order): Promise<void> {
  // Cosmos DB upsert — creates or replaces the document
  await container().items.upsert(order);
}

export async function getOrderById(id: string): Promise<Order | null> {
  // Both id and partition key value are the same (partition key path = /id)
  const { resource } = await container().item(id, id).read<Order>();
  return resource ?? null;
}
