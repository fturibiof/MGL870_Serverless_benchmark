import type { ShippingAddress } from "./types.js";

const SHIPPING_SERVICE_URL = process.env["SHIPPING_SERVICE_URL"] ?? "http://localhost:3003";

export interface ShipmentResult {
  success: boolean;
  shipmentId?: string;
  error?: string;
}

export async function requestShipment(
  orderId: string,
  shippingAddress: ShippingAddress | undefined
): Promise<ShipmentResult> {
  const res = await fetch(`${SHIPPING_SERVICE_URL}/shipments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orderId, shippingAddress }),
  });

  const body = await res.json() as Record<string, unknown>;

  if (!res.ok) {
    return { success: false, error: (body["error"] as string) ?? "Shipping service error" };
  }

  return { success: true, shipmentId: body["id"] as string };
}
