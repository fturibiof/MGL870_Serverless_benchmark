/**
 * SQS adapter: publishes domain events to the Order Events queue.
 * Implements the EventPublisher port from @mgl870/core.
 */
import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs";
import type { Order } from "../shared/types.js";

const QUEUE_URL = process.env["ORDER_QUEUE_URL"]!;
const sqs = new SQSClient({});

export async function publishOrderEvent(eventType: string, order: Order): Promise<void> {
  await sqs.send(
    new SendMessageCommand({
      QueueUrl: QUEUE_URL,
      MessageBody: JSON.stringify({ event: eventType, ...order }),
      MessageAttributes: {
        EventType: { DataType: "String", StringValue: eventType },
      },
    })
  );
}
