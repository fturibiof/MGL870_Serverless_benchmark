# Benchmarks (k6 + Chart Generator)

Load-testing suite to compare **Monolith**, **Microservices**, and **Azure Serverless** across 4 targeted scenarios.

## 1. Prerequisites

```powershell
# Install k6
winget install -e --id Grafana.k6

# (Optional) Python + matplotlib for side-by-side comparison PNG charts
pip install matplotlib
```

## 2. Scenarios

| Script | What it tests | Serverless insight |
|---|---|---|
| `01-cold-start.js` | 15 sequential requests after idle | Exposes Consumption-plan cold start spike vs. always-on VMs |
| `02-steady-state.js` | Ramping `5 → 20 → 40 VUs` across 20 SKUs | Baseline compute, DB, and network overhead |
| `03-burst-spike.js` | Sudden jump `2 → 80 VUs` in 5s | Highlights elastic Serverless scaling vs. 2-vCPU VM saturation |
| `04-hot-sku-contention.js` | 30 VUs ordering the same SKU (`ITEM-001`) | Compares PostgreSQL `FOR UPDATE` locks vs. Cosmos DB ETag `412` conflicts |

## 3. Running Tests

Use [run-all.ps1](./run-all.ps1) from PowerShell—it automatically saves a summary JSON, raw CSV, and interactive HTML dashboard in `benchmarks/results/`:

```powershell
cd benchmarks

# Monolith
.\run-all.ps1 -Arch monolith -Scenario 02-steady-state -BaseUrl http://<MONOLITH_IP>:3000

# Microservices
.\run-all.ps1 -Arch microservices -Scenario 02-steady-state -BaseUrl http://<MICROSERVICES_IP>

# Azure Serverless
.\run-all.ps1 -Arch serverless -Scenario 02-steady-state -BaseUrl https://<FUNCTION_APP>.azurewebsites.net/api
```

> **Cold-start tip for `01-cold-start`:** Wait 15+ minutes after deploying/testing Azure Functions, seed inventory manually once, wait again, then run with `-SkipSeed` so `setup()` doesn't warm up the Function App before request #1:
> ```powershell
> .\run-all.ps1 -Arch serverless -Scenario 01-cold-start -BaseUrl https://<FUNCTION_APP>.azurewebsites.net/api -SkipSeed
> ```

## 4. Generating Visual Comparison Charts

Each run produces an interactive standalone HTML report in `benchmarks/results/<scenario>-<arch>.html`.

To generate **side-by-side comparison PNGs** across all 3 architectures in `benchmarks/charts/`:

```powershell
python plot_results.py
```
