/**
 * Azure Functions entry point — registers all HTTP-triggered functions.
 *
 * The Azure Functions v4 Node.js programming model discovers functions
 * via the `main` field in package.json (pointing to dist/index.js).
 * All functions are registered here using app.http().
 */
import { app } from "@azure/functions";
import { createOrder, getOrder } from "./src/functions/order-function";
import { listInventory, getInventory, upsertInventory, seedInventory } from "./src/functions/inventory-function";
import { handler as paymentHandler } from "./src/functions/payment-function";

// ── Order routes ─────────────────────────────────────────────────────────────
app.http("createOrder", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "orders",
  handler: createOrder,
});

app.http("getOrder", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "orders/{id}",
  handler: getOrder,
});

// ── Inventory routes ──────────────────────────────────────────────────────────
// Note: "inventory/seed" must be registered BEFORE "inventory/{sku}" so the
// router matches the literal path first (Azure Functions uses route priority).
app.http("seedInventory", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "inventory/seed",
  handler: seedInventory,
});

app.http("listInventory", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "inventory",
  handler: listInventory,
});

app.http("getInventoryItem", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "inventory/{sku}",
  handler: getInventory,
});

app.http("upsertInventory", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "inventory",
  handler: upsertInventory,
});

// ── Payment route (useful for direct testing) ────────────────────────────────
app.http("processPayment", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "payments/process",
  handler: paymentHandler,
});
