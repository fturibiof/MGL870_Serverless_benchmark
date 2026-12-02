import type { PaymentInformation } from "./types.js";

export interface PaymentResult {
  success: boolean;
  declineReason?: string;
}

/**
 * Simulates a payment gateway call.
 *
 * Configurable via environment variables so load tests can tune failure rates
 * and latency without code changes:
 *   PAYMENT_DECLINE_RATE  — fraction of requests declined (default 0.05 = 5 %)
 *   PAYMENT_MIN_DELAY_MS  — minimum simulated gateway latency (default 50 ms)
 *   PAYMENT_MAX_DELAY_MS  — maximum simulated gateway latency (default 150 ms)
 */
export async function processPayment(
  info: PaymentInformation,
  _amountCents: number
): Promise<PaymentResult> {
  const declineRate = Number(process.env["PAYMENT_DECLINE_RATE"] ?? 0.05);
  const minDelay = Number(process.env["PAYMENT_MIN_DELAY_MS"] ?? 50);
  const maxDelay = Number(process.env["PAYMENT_MAX_DELAY_MS"] ?? 150);

  // Simulate network round-trip to payment gateway
  const delay = minDelay + Math.random() * (maxDelay - minDelay);
  await new Promise((resolve) => setTimeout(resolve, delay));

  // Reject obviously invalid card numbers
  const digits = info.cardNumber.replace(/\s+/g, "");
  if (digits.length < 13 || !/^\d+$/.test(digits)) {
    return { success: false, declineReason: "Invalid card number format" };
  }

  // Simulate random decline
  if (Math.random() < declineRate) {
    return { success: false, declineReason: "Card declined by issuer" };
  }

  return { success: true };
}
