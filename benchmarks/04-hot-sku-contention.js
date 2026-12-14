/**
 * Scenario 4: Hot-SKU Contention (Concurrency & Locking)
 *
 * 30 VUs concurrently order the EXACT SAME SKU (ITEM-001).
 * Stock is seeded to 100,000 so it never runs out logically — any 422
 * responses represent optimistic concurrency conflicts (Cosmos DB ETag 412).
 *
 * Expected behavior:
 *   - Monolith:      PostgreSQL FOR UPDATE held across payment → high latency, 0 conflicts
 *   - Microservices: PostgreSQL FOR UPDATE released before payment → moderate latency, 0 conflicts
 *   - Serverless:    Cosmos DB ETag IfMatch → low latency, higher 422 conflict rate
 */
import { sleep } from "k6";
import { seedInventory, placeOrder } from "./lib/common.js";

export const options = {
  scenarios: {
    hot_sku: {
      executor: "constant-vus",
      vus: 30,
      duration: "45s",
    },
  },
};

export function setup() {
  seedInventory(1, 100000);
}

export default function () {
  placeOrder("ITEM-001");
  sleep(0.1);
}
