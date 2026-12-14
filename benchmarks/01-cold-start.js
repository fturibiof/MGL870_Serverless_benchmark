/**
 * Scenario 1: Cold Start vs. Warm Baseline
 *
 * Run this AFTER leaving the Azure Function App idle for 15+ minutes
 * (so the Consumption plan scales to zero).
 *
 * Sends 15 sequential requests with 1 VU and logs the very first request
 * separately from the subsequent warm requests.
 */
import { sleep } from "k6";
import { Trend } from "k6/metrics";
import { seedInventory, placeOrder } from "./lib/common.js";

const firstRequestDuration = new Trend("first_request_duration_ms", true);
const warmRequestDuration = new Trend("warm_request_duration_ms", true);

export const options = {
  scenarios: {
    cold_vs_warm: {
      executor: "per-vu-iterations",
      vus: 1,
      iterations: 15,
      maxDuration: "2m",
    },
  },
};

export function setup() {
  // Note: setup() itself hits /inventory/seed before iteration 0!
  // If you want iteration 0 of /orders to also experience a cold order handler,
  // note that the Function App host wakes up during setup(). For a true
  // host-level cold start on POST /orders, pass -e SKIP_SEED=true after seeding manually.
  if (__ENV.SKIP_SEED !== "true") {
    seedInventory(5, 100000);
  }
}

export default function () {
  const { res } = placeOrder("ITEM-001");

  if (__ITER === 0) {
    firstRequestDuration.add(res.timings.duration);
    console.log(`[ITER 0 - First Request] status=${res.status} duration=${res.timings.duration.toFixed(1)} ms`);
  } else {
    warmRequestDuration.add(res.timings.duration);
    console.log(`[ITER ${__ITER} - Warm] status=${res.status} duration=${res.timings.duration.toFixed(1)} ms`);
  }

  sleep(0.5);
}
