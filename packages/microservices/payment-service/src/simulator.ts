import type { PaymentInformation } from "./types.js";

/** Simulates calling a third-party payment gateway. */
export async function simulateGateway(
  info: PaymentInformation,
  _amount: number
): Promise<{ approved: boolean; declineReason?: string }> {
  const declineRate = Number(process.env["PAYMENT_DECLINE_RATE"] ?? 0.05);
  const minMs = Number(process.env["PAYMENT_MIN_DELAY_MS"] ?? 50);
  const maxMs = Number(process.env["PAYMENT_MAX_DELAY_MS"] ?? 150);

  await new Promise((r) => setTimeout(r, minMs + Math.random() * (maxMs - minMs)));

  const digits = info.cardNumber.replace(/\s+/g, "");
  if (digits.length < 13 || !/^\d+$/.test(digits)) {
    return { approved: false, declineReason: "Invalid card number format" };
  }

  if (Math.random() < declineRate) {
    return { approved: false, declineReason: "Card declined by issuer" };
  }

  return { approved: true };
}
