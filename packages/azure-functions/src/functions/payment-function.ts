/**
 * Payment function.
 *
 * Exports TWO things:
 *   1. processPayment() — pure business logic, called in-process by the Order function.
 *   2. handler()        — Azure Functions HTTP trigger wrapper (for direct HTTP testing).
 *
 * Since all functions live in the same Function App (same Node.js process),
 * the Order function imports and calls processPayment() directly — no network
 * hop. This is the key architectural difference from the microservices version
 * (which uses HTTP between containers) and from the AWS Lambda version (which
 * uses Lambda.InvokeCommand).
 *
 * In a larger system you would split this into a separate Function App to get
 * truly independent scaling and deployment — at the cost of an extra HTTP call.
 */
import { HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import { getDatabase } from "../adapters/cosmos-client";
import { v4 as uuidv4 } from "uuid";
import type { ChargeRequest, ChargeResponse, Payment } from "../shared/types";

const DECLINE_RATE = Number(process.env["PAYMENT_DECLINE_RATE"] ?? 0.05);
const MIN_DELAY = Number(process.env["PAYMENT_MIN_DELAY_MS"] ?? 50);
const MAX_DELAY = Number(process.env["PAYMENT_MAX_DELAY_MS"] ?? 150);

async function simulateGateway(
  cardNumber: string
): Promise<{ approved: boolean; declineReason?: string }> {
  await new Promise((r) => setTimeout(r, MIN_DELAY + Math.random() * (MAX_DELAY - MIN_DELAY)));

  const digits = cardNumber.replace(/\s+/g, "");
  if (digits.length < 13 || !/^\d+$/.test(digits)) {
    return { approved: false, declineReason: "Invalid card number format" };
  }
  if (Math.random() < DECLINE_RATE) {
    return { approved: false, declineReason: "Card declined by issuer" };
  }
  return { approved: true };
}

/** Core payment logic — called directly by the Order function (in-process). */
export async function processPayment(request: ChargeRequest): Promise<ChargeResponse> {
  const { orderId, amount, paymentInformation } = request;
  const gateway = await simulateGateway(paymentInformation.cardNumber);

  const id = uuidv4();
  const cardLast4 = paymentInformation.cardNumber.replace(/\s+/g, "").slice(-4);
  const status: "APPROVED" | "DECLINED" = gateway.approved ? "APPROVED" : "DECLINED";

  const payment: Payment = {
    id,
    orderId,  // partition key
    cardLast4,
    amount,
    status,
    declineReason: gateway.declineReason,
    createdAt: new Date().toISOString(),
  };

  await getDatabase().container("payments").items.create(payment);

  return { id, orderId, status, declineReason: gateway.declineReason };
}

/** HTTP trigger — useful for testing the payment function directly. */
export async function handler(
  request: HttpRequest,
  _context: InvocationContext
): Promise<HttpResponseInit> {
  try {
    const body = (await request.json()) as ChargeRequest;
    const result = await processPayment(body);
    return { status: result.status === "APPROVED" ? 200 : 402, jsonBody: result };
  } catch (e) {
    return { status: 500, jsonBody: { error: "Internal server error." } };
  }
}
