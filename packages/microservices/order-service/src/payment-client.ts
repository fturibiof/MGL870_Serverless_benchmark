import type { PaymentInformation } from "./types.js";

const PAYMENT_SERVICE_URL = process.env["PAYMENT_SERVICE_URL"] ?? "http://localhost:3002";

export interface PaymentResult {
  success: boolean;
  paymentId?: string;
  declineReason?: string;
}

export async function requestPayment(
  orderId: string,
  amount: number,
  paymentInformation: PaymentInformation
): Promise<PaymentResult> {
  const res = await fetch(`${PAYMENT_SERVICE_URL}/payments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orderId, amount, paymentInformation }),
  });

  const body = await res.json() as Record<string, unknown>;

  if (!res.ok) {
    return { success: false, declineReason: (body["error"] as string) ?? "Payment service error" };
  }

  return {
    success: (body["status"] as string) === "APPROVED",
    paymentId: body["id"] as string,
    declineReason: body["declineReason"] as string | undefined,
  };
}
