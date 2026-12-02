/**
 * Azure Queue Storage adapter — publishes domain events.
 *
 * Azure Queue Storage messages must be base64-encoded strings.
 * The queue is created lazily on first use (createIfNotExists).
 */
import { QueueClient } from "@azure/storage-queue";
import type { Order } from "../shared/types";

function getQueueClient(): QueueClient {
  const connectionString = process.env["AZURE_STORAGE_CONNECTION_STRING"]!;
  const queueName = process.env["ORDER_QUEUE_NAME"] ?? "order-events";
  return new QueueClient(connectionString, queueName);
}

export async function publishOrderEvent(eventType: string, order: Order): Promise<void> {
  const client = getQueueClient();
  await client.createIfNotExists(); // no-op if queue already exists
  const message = Buffer.from(JSON.stringify({ event: eventType, ...order })).toString("base64");
  await client.sendMessage(message);
}
