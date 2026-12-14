/**
 * Scenario 2: Steady-State Multi-SKU Throughput & Latency
 *
 * Ramps VUs gradually across 20 different SKUs (ITEM-001 .. ITEM-020)
 * to minimize single-row lock contention and measure baseline compute,
 * database, and inter-service overhead.
 */
import { sleep } from "k6";
import { seedInventory, placeOrder, fetchOrder } from "./lib/common.js";

const SKU_COUNT = 20;
const INCLUDE_READ = __ENV.INCLUDE_READ === "true";

export const options = {
  scenarios: {
    steady_ramp: {
      executor: "ramping-vus",
      startVUs: 1,
      stages: [
        { duration: "15s", target: 5 },  // warm-up
        { duration: "30s", target: 20 }, // moderate load
        { duration: "45s", target: 40 }, // sustained load
        { duration: "15s", target: 0 },  // cool-down
      ],
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.05"],
  },
};

export function setup() {
  seedInventory(SKU_COUNT, 100000);
}

export default function () {
  const idx = Math.floor(Math.random() * SKU_COUNT) + 1;
  const sku = `ITEM-${String(idx).padStart(3, "0")}`;

  const { body } = placeOrder(sku);

  if (INCLUDE_READ && body && body.id) {
    fetchOrder(body.id);
  }

  sleep(0.2);
}
