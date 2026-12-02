/**
 * Payment Lambda handler.
 *
 * NOT exposed via API Gateway — invoked directly by the Order Lambda
 * using InvokeCommand (InvocationType: RequestResponse).
 *
 * Input:  ChargeRequest  (plain JSON, not an API Gateway event)
 * Output: ChargeResponse (plain JSON, not an API Gateway result)
 *
 * This keeps the payment simulator as a separate unit of deployment
 * (independent scaling, independent logging, independent IAM)
 * while still being synchronous from the Order Lambda's perspective.
 */
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";
import { v4 as uuidv4 } from "uuid";
import type { ChargeRequest, ChargeResponse } from "../shared/types.js";

const TABLE_NAME = process.env["PAYMENTS_TABLE"]!;
const dynamo = DynamoDBDocumentClient.from(new DynamoDBClient({}));

// Configurable via environment variables (set in Terraform)
const DECLINE_RATE = Number(process.env["PAYMENT_DECLINE_RATE"] ?? 0.05);
const MIN_DELAY_MS = Number(process.env["PAYMENT_MIN_DELAY_MS"] ?? 50);
const MAX_DELAY_MS = Number(process.env["PAYMENT_MAX_DELAY_MS"] ?? 150);

async function simulateGateway(
  cardNumber: string
): Promise<{ approved: boolean; declineReason?: string }> {
  // Simulate payment gateway network latency
  const delay = MIN_DELAY_MS + Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS);
  await new Promise((r) => setTimeout(r, delay));

  const digits = cardNumber.replace(/\s+/g, "");
  if (digits.length < 13 || !/^\d+$/.test(digits)) {
    return { approved: false, declineReason: "Invalid card number format" };
  }
  if (Math.random() < DECLINE_RATE) {
    return { approved: false, declineReason: "Card declined by issuer" };
  }
  return { approved: true };
}

// Lambda handler — receives a plain ChargeRequest, NOT an API Gateway event
export async function handler(event: ChargeRequest): Promise<ChargeResponse> {
  const { orderId, amount, paymentInformation } = event;

  const gateway = await simulateGateway(paymentInformation.cardNumber);
  const id = uuidv4();
  const cardLast4 = paymentInformation.cardNumber.replace(/\s+/g, "").slice(-4);
  const status = gateway.approved ? "APPROVED" : "DECLINED";
  const createdAt = new Date().toISOString();

  // Persist payment record in its own DynamoDB table
  await dynamo.send(
    new PutCommand({
      TableName: TABLE_NAME,
      Item: {
        id,
        orderId,
        cardLast4,
        amount,
        status,
        declineReason: gateway.declineReason ?? null,
        createdAt,
      },
    })
  );

  return { id, orderId, status, declineReason: gateway.declineReason };
}
