import http from "k6/http";
import { check } from "k6";
import { Counter, Trend } from "k6/metrics";

export const BASE_URL = (__ENV.BASE_URL || "http://localhost:3000").replace(/\/+$/, "");

// Custom metrics to track business outcomes consistently across all 3 architectures
export const ordersProcessed = new Counter("orders_processed");
export const ordersDeclined = new Counter("orders_declined_payment");
export const ordersStockConflict = new Counter("orders_stock_conflict");
export const ordersUnexpectedError = new Counter("orders_unexpected_error");

export const createOrderDuration = new Trend("create_order_duration_ms", true);
export const getOrderDuration = new Trend("get_order_duration_ms", true);

/**
 * Seeds `skuCount` items (ITEM-001 .. ITEM-XXX) with `quantity` units each.
 */
export function seedInventory(skuCount, quantity = 100000) {
  const items = [];
  for (let i = 1; i <= skuCount; i++) {
    const sku = `ITEM-${String(i).padStart(3, "0")}`;
    items.push({ sku, availableQuantity: quantity, unitPrice: 1000 });
  }

  const res = http.post(`${BASE_URL}/inventory/seed`, JSON.stringify(items), {
    headers: { "Content-Type": "application/json" },
    timeout: "30s",
  });

  const ok = check(res, {
    "inventory seeded (201)": (r) => r.status === 201,
  });

  if (!ok) {
    throw new Error(`Failed to seed inventory at ${BASE_URL}/inventory/seed: ${res.status} ${res.body}`);
  }
}

/**
 * Sends POST /orders for the given SKU and records latency + business outcome.
 */
export function placeOrder(sku) {
  const payload = JSON.stringify({
    customerId: `CUST-${__VU}-${__ITER}`,
    items: [{ sku, quantity: 1 }],
    paymentInformation: {
      cardNumber: "4111111111111111",
      cardHolder: "Jane Doe",
      expiryDate: "12/28",
      cvv: "123",
    },
    shippingAddress: {
      street: "123 Main St",
      city: "Springfield",
      state: "IL",
      zipCode: "62701",
      country: "US",
    },
  });

  const res = http.post(`${BASE_URL}/orders`, payload, {
    headers: { "Content-Type": "application/json" },
    // Treat 201 (PROCESSED/FAILED payment) and 422 (stock/ETag conflict) as expected HTTP codes
    // so k6's http_req_failed only tracks true 5xx/timeout/network failures.
    responseCallback: http.expectedStatuses(201, 422),
    timeout: "30s",
  });

  createOrderDuration.add(res.timings.duration);

  if (res.status === 201) {
    try {
      const body = res.json();
      if (body.status === "PROCESSED") {
        ordersProcessed.add(1);
      } else if (body.status === "FAILED") {
        ordersDeclined.add(1);
      }
      return { res, body };
    } catch {
      ordersUnexpectedError.add(1);
      return { res, body: null };
    }
  } else if (res.status === 422) {
    ordersStockConflict.add(1);
    return { res, body: null };
  } else {
    ordersUnexpectedError.add(1);
    return { res, body: null };
  }
}

/**
 * Optionally fetches GET /orders/:id and records latency.
 */
export function fetchOrder(orderId) {
  const res = http.get(`${BASE_URL}/orders/${orderId}`, { timeout: "15s" });
  getOrderDuration.add(res.timings.duration);
  check(res, { "GET /orders/:id is 200": (r) => r.status === 200 });
  return res;
}
