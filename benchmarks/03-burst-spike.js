/**
 * Scenario 3: Sudden Burst / Spike Test
 *
 * Jumps abruptly from 2 VUs to 80 VUs in 5 seconds and holds for 45 seconds.
 * Designed to highlight Serverless auto-scaling vs. fixed 2-vCPU VM saturation.
 */
import { sleep } from "k6";
import { seedInventory, placeOrder } from "./lib/common.js";

const SKU_COUNT = 20;

export const options = {
  scenarios: {
    burst_spike: {
      executor: "ramping-vus",
      startVUs: 2,
      stages: [
        { duration: "15s", target: 2 },  // quiet baseline
        { duration: "5s",  target: 80 }, // sudden traffic spike
        { duration: "45s", target: 80 }, // sustained peak
        { duration: "15s", target: 0 },  // cool-down
      ],
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.10"],
  },
};

export function setup() {
  seedInventory(SKU_COUNT, 100000);
}

export default function () {
  const idx = Math.floor(Math.random() * SKU_COUNT) + 1;
  const sku = `ITEM-${String(idx).padStart(3, "0")}`;

  placeOrder(sku);
  sleep(0.1);
}
