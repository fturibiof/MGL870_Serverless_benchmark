# MGL870 Benchmark Execution & Scenario Guide

This guide explains how each k6 scenario in `benchmarks/` works, what architectural property it isolates across **Monolith**, **Microservices**, and **Azure Serverless**, how to interpret the outcomes, and how to run all tests cleanly.

---

## 1. Targets Under Test

All three architectures are deployed in **`westus`** and expose the same relative endpoints (`/inventory/seed`, `/orders`, `/orders/{id}`), so the same k6 scripts work against all three by switching `-BaseUrl`:

| Architecture | `-Arch` value | `-BaseUrl` format | Hosting & Database |
|---|---|---|---|
| **Monolith** | `monolith` | `http://<MONOLITH_VM_IP>:3000` | Ubuntu VM (`westus`, 2 vCPU / 4 GB), Express + PostgreSQL (`orders_db`) |
| **Microservices** | `microservices` | `http://<MICROSERVICES_VM_IP>` | Ubuntu VM (`westus`, 2 vCPU / 4 GB), Nginx (`:80`) + 3 Express services + 3 Postgres DBs |
| **Serverless** | `serverless` | `https://<CONTAINER_APP_FQDN>/api` | Azure Container Apps (`westus`, `min_replicas=0`, `max_replicas=10`) + Cosmos DB Serverless + Queue Storage |

---

## 2. Execution Plan, Order & Timing

There are **4 scenarios** (12 runs total across the 3 architectures).

| Scenario | Duration per Arch | Total (3 Archs) | Recommended Order |
|---|---|---|---|
| `01-cold-start` | ~15s | ~45s | **Run #1** (run Serverless *first* while scaled to zero) |
| `02-steady-state` | 1m 45s | ~5m 15s | **Run #2** |
| `03-burst-spike` | 1m 20s | ~4m 00s | **Run #3** |
| `04-hot-sku-contention` | 45s | ~2m 15s | **Run #4** |
| **Total active run time** | **~4m 05s** | **~12m 15s** | — |

> [!IMPORTANT]
> **Run architectures sequentially, not in parallel:** Even though the 3 targets are separate cloud deployments, all k6 processes run on your **single PC** and share your CPU, local network bandwidth, and ephemeral ports. Running three 80-VU burst tests simultaneously (240 VUs total) can saturate your client machine and distort latency for all three. Running sequentially takes ~12–13 minutes total and produces clean, uncontaminated results.

> [!TIP]
> **Clearing old results:** Before starting a fresh region run, clear `benchmarks/results/` and `benchmarks/charts/` so old numbers don't mix with the new `westus` runs:
> ```powershell
> Remove-Item benchmarks\results\* -Force -ErrorAction SilentlyContinue
> Remove-Item benchmarks\charts\*  -Force -ErrorAction SilentlyContinue
> ```

---

## 3. Shared Test Mechanics (`benchmarks/lib/common.js`)

Every scenario uses [`lib/common.js`](./lib/common.js):

- **`setup()` seeding:** Calls `POST /inventory/seed` before VUs start to populate `ITEM-001` .. `ITEM-0XX` with `100,000` units each (`unitPrice: 1000` cents).
- **Expected HTTP status handling:** `http.expectedStatuses(201, 422)` ensures k6 does **not** count expected `422` stock/ETag conflicts as HTTP failures; `http_req_failed` only tracks unexpected `5xx`/timeout/network errors.
- **Custom k6 metrics recorded:**
  - `create_order_duration_ms` (Trend): End-to-end `POST /orders` latency.
  - `get_order_duration_ms` (Trend): `GET /orders/{id}` latency (when `INCLUDE_READ=true` in Scenario 2).
  - `orders_processed` (Counter): Orders ending in `status: "PROCESSED"`.
  - `orders_declined_payment` (Counter): Orders ending in `status: "FAILED"` (~5% simulated payment decline).
  - `orders_stock_conflict` (Counter): `422` responses (optimistic concurrency / ETag `412` conflicts).
  - `orders_unexpected_error` (Counter): Any non-201/422 response or parse error.

---

## 4. Scenario-by-Scenario Breakdown

### Scenario 1: `01-cold-start.js` — Cold Start vs. Warm Baseline

- **k6 Configuration:** `per-vu-iterations`, `1 VU`, `15` sequential iterations, `0.5s` sleep, single SKU (`ITEM-001`).
- **How it works:**
  - Sends 15 sequential `POST /orders` requests and tracks **Iteration 0** (`first_request_duration_ms`) separately from **Iterations 1–14** (`warm_request_duration_ms`).
  - Passing `-SkipSeed` skips `setup()`'s `POST /inventory/seed` call so the serverless instance isn't woken up before Iteration 0.
- **What it is testing:**
  - The **scale-to-zero penalty** of Serverless compared to always-on Monolith and Microservices containers.
- **What we can find out from the outcome:**
  - **Cold start tax (`ITER 0` vs. `ITER 1..14`):** How many extra milliseconds (or seconds) the first request pays while Azure spins up the container, starts the Node.js Functions host, and opens the first `CosmosClient` connection.
  - **Warm baseline comparison:** Once warm (`ITER 1..14`), how Serverless compares to Monolith and Microservices when there is zero concurrency (`1 VU`)—showing pure baseline compute + DB network latency.
  - **Visual proof:** `01-cold-start-timeseries.png` plots request #1 through #15, making the initial spike immediately visible.

#### How to run Scenario 1
*(Seed `ITEM-001` once, wait 15+ minutes with zero traffic on Serverless so it scales to 0, then run Serverless with `-SkipSeed` **before** running Scenarios 2–4.)*

```powershell
cd benchmarks

.\run-all.ps1 -Arch serverless    -Scenario 01-cold-start -BaseUrl https://<CONTAINER_APP_FQDN>/api -SkipSeed
.\run-all.ps1 -Arch monolith      -Scenario 01-cold-start -BaseUrl http://<MONOLITH_VM_IP>:3000
.\run-all.ps1 -Arch microservices -Scenario 01-cold-start -BaseUrl http://<MICROSERVICES_VM_IP>
```

---

### Scenario 2: `02-steady-state.js` — Steady-State Multi-SKU Throughput & Latency

- **k6 Configuration:** `ramping-vus`: `15s → 5 VUs`, `30s → 20 VUs`, `45s → 40 VUs`, `15s → 0 VUs`, `0.2s` sleep, randomized across **20 SKUs** (`ITEM-001`..`ITEM-020`).
- **What it is testing:**
  - **Normal operating overhead** under moderate, predictable load with minimal row-lock contention (20 SKUs spread the writes out).
- **What we can find out from the outcome:**
  - **Inter-service communication cost (Monolith vs. Microservices):** Since both run on identical `Standard_B2pls_v2` VMs, the latency/throughput gap between them isolates the cost of Nginx routing + 2 internal HTTP hops (`order-service` → `payment-service` → `shipping-service`) + 3 separate DB writes.
  - **Cloud DB & Queue overhead (Serverless vs. Monolith):** Shows how Cosmos DB HTTPS calls + Azure Queue Storage (`order-events`) compare against a local PostgreSQL pool on the same VM, and whether Container Apps' auto-scaling (`concurrent_requests = 10`) already kicks in at 40 VUs.
  - **Tail latency (`p90` / `p95`):** Reveals how smoothly each architecture handles sustained moderate concurrency.

#### How to run Scenario 2
```powershell
cd benchmarks

.\run-all.ps1 -Arch monolith      -Scenario 02-steady-state -BaseUrl http://<MONOLITH_VM_IP>:3000
.\run-all.ps1 -Arch microservices -Scenario 02-steady-state -BaseUrl http://<MICROSERVICES_VM_IP>
.\run-all.ps1 -Arch serverless    -Scenario 02-steady-state -BaseUrl https://<CONTAINER_APP_FQDN>/api
```

---

### Scenario 3: `03-burst-spike.js` — Sudden Traffic Spike / Elasticity

- **k6 Configuration:** `ramping-vus`: `15s @ 2 VUs` → `5s → 80 VUs` → `45s @ 80 VUs` → `15s → 0 VUs`, `0.1s` sleep, randomized across **20 SKUs**.
- **What it is testing:**
  - **Elasticity vs. fixed-capacity saturation** when traffic jumps 40x in 5 seconds.
- **What we can find out from the outcome:**
  - **Serverless scaling curve:** Azure Container Apps scales from `1` up to `10` replicas (`1` replica per `10` concurrent requests). Look at the HTML dashboard's latency-over-time graph: you'll see a brief spike during the first seconds of the burst while new replicas boot, followed by latency dropping back down as capacity scales out.
  - **Fixed-VM bottleneck (Monolith & Microservices):** Both VMs are capped at **2 vCPUs / 4 GB RAM** and a `pg` pool of `10` connections. At 80 VUs, requests queue behind the connection pool and CPU—showing higher `p95` latency, flatter throughput ceiling, or timeouts compared to Serverless.
  - **Core Serverless trade-off:** Quantifies whether Serverless's burst elasticity outweighs its cold-start/per-request overhead.

#### How to run Scenario 3
```powershell
cd benchmarks

.\run-all.ps1 -Arch monolith      -Scenario 03-burst-spike -BaseUrl http://<MONOLITH_VM_IP>:3000
.\run-all.ps1 -Arch microservices -Scenario 03-burst-spike -BaseUrl http://<MICROSERVICES_VM_IP>
.\run-all.ps1 -Arch serverless    -Scenario 03-burst-spike -BaseUrl https://<CONTAINER_APP_FQDN>/api
```

---

### Scenario 4: `04-hot-sku-contention.js` — Hot-SKU Concurrency & Locking

- **k6 Configuration:** `constant-vus`: `30 VUs` for `45s`, `0.1s` sleep, all ordering **the exact same SKU (`ITEM-001`)**. Stock is seeded to `100,000`, so stock never runs out logically.
- **What it is testing:**
  - **Database concurrency control** when many users try to buy the same item simultaneously (e.g., a flash sale).
- **What we can find out from the outcome:**
  - **Monolith (Pessimistic long lock):** `SELECT ... FOR UPDATE` locks `ITEM-001` across the **entire `50–150 ms` payment simulation**. Requests serialize strictly one-by-one → very high `avg`/`p95` latency and low throughput (`~6–10 req/s`), but **0** `orders_stock_conflict` errors.
  - **Microservices (Pessimistic short lock):** `FOR UPDATE` is released *before* the HTTP call to `payment-service` → much higher throughput and lower latency than the Monolith here, still **0** `422` conflicts.
  - **Serverless / Cosmos DB (Optimistic concurrency):** Uses `ETag` (`IfMatch`) with **no locks**. Latency stays fast, **but** concurrent writes to `ITEM-001` collide (`412 Precondition Failed` → mapped to `422`), producing a high `orders_stock_conflict` count in `04-hot-sku-contention-outcomes.png`. This demonstrates a classic **consistency/retry vs. latency** trade-off in distributed NoSQL systems.

#### How to run Scenario 4
```powershell
cd benchmarks

.\run-all.ps1 -Arch monolith      -Scenario 04-hot-sku-contention -BaseUrl http://<MONOLITH_VM_IP>:3000
.\run-all.ps1 -Arch microservices -Scenario 04-hot-sku-contention -BaseUrl http://<MICROSERVICES_VM_IP>
.\run-all.ps1 -Arch serverless    -Scenario 04-hot-sku-contention -BaseUrl https://<CONTAINER_APP_FQDN>/api
```

---

## 5. Outputs & Generating Visual Charts

Every [`run-all.ps1`](./run-all.ps1) run saves three files in `benchmarks/results/`:
- `<scenario>-<arch>.json` — Aggregated summary metrics (`avg`, `med`, `p(90)`, `p(95)`, `rate`, custom counters).
- `<scenario>-<arch>.csv` — Per-request timestamped data for time-series plots.
- `<scenario>-<arch>.html` — Standalone interactive k6 web dashboard report (open in any browser to inspect latency-over-time curves!).

Generate side-by-side comparison PNGs in `benchmarks/charts/`:

```powershell
# One-time setup
pip install matplotlib

# Generate all comparison charts
cd benchmarks
python plot_results.py
```

Charts produced:
- `<scenario>-latency-throughput.png` — Grouped bars (`Avg`, `p50`, `p90`, `p95`) + throughput (`req/s`).
- `<scenario>-outcomes.png` — Stacked bar chart of `Processed`, `Payment Declined`, `Stock / ETag Conflict (422)`, and `Unexpected Error`.
- `01-cold-start-timeseries.png` — Line chart of request #1..#15 response times showing the Serverless cold-start spike.

---

## 6. Clean-Up After Benchmarking

When all runs and charts are finished, tear down all 3 Azure stacks so you don't burn remaining student credits:

```powershell
cd terraform\azure-monolith      && terraform destroy
cd ..\azure-microservices        && terraform destroy
cd ..\azure                      && terraform destroy
```
