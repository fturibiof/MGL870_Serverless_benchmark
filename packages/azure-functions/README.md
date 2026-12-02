# @mgl870/azure-functions

Azure Functions serverless implementation — the Azure equivalent of the AWS Lambda version, used as the **serverless baseline** in the MGL870 architecture benchmark.

## Service mapping (AWS → Azure)

| AWS | Azure |
|---|---|
| Lambda | Azure Functions (Consumption plan) |
| API Gateway v2 | Azure Functions HTTP triggers (built-in) |
| DynamoDB | Azure Cosmos DB (NoSQL, Serverless mode) |
| SQS | Azure Queue Storage |
| IAM roles | Managed Identity (not configured for simplicity) |
| CloudWatch | Application Insights |

## Project structure

```
packages/azure-functions/
├── index.ts                        ← Registers all functions (v4 programming model)
├── host.json                       ← Azure Functions host configuration
├── local.settings.json             ← Local environment variables (not committed)
├── src/
│   ├── shared/types.ts
│   ├── adapters/
│   │   ├── cosmos-client.ts        ← Singleton Cosmos DB client
│   │   ├── cosmos-order-repository.ts
│   │   ├── cosmos-inventory-repository.ts
│   │   └── azure-queue-publisher.ts
│   └── functions/
│       ├── order-function.ts       ← POST /api/orders, GET /api/orders/{id}
│       ├── inventory-function.ts   ← GET/POST /api/inventory
│       └── payment-function.ts     ← processPayment() + HTTP trigger
└── terraform/azure/                ← Azure infrastructure (IaC)
```

## Local development (no Azure account needed)

### Prerequisites
```bash
# 1. Azure Functions Core Tools
npm install -g azure-functions-core-tools@4

# 2. Azurite (Azure Storage emulator) — for Queue Storage
npm install -g azurite

# 3. Cosmos DB Emulator
# Windows: download from https://aka.ms/cosmosdb-emulator
# Docker (Linux/Mac):
# docker run -p 8081:8081 --env AZURE_COSMOS_EMULATOR_PARTITION_COUNT=10 \
#   mcr.microsoft.com/cosmosdb/linux/azure-cosmos-emulator
```

### Start local services
```bash
# Terminal 1: start Azurite (storage emulator)
azurite --location ./azurite-data --debug ./azurite-debug.log

# Terminal 2: build and start functions
cd packages/azure-functions
npm install
npm run start      # builds TypeScript then starts func
```

### Test locally
```bash
# Seed inventory
curl -X POST http://localhost:7071/api/inventory/seed \
  -H "Content-Type: application/json" \
  -d '[{"sku":"ITEM-001","availableQuantity":1000,"unitPrice":1000}]'

# Create order
curl -X POST http://localhost:7071/api/orders \
  -H "Content-Type: application/json" \
  -d '{
    "customerId": "CUST-42",
    "items": [{"sku":"ITEM-001","quantity":1}],
    "paymentInformation": {"cardNumber":"4111111111111111","cardHolder":"Jane Doe","expiryDate":"12/28","cvv":"123"},
    "shippingAddress": {"street":"123 Main St","city":"Springfield","state":"IL","zipCode":"62701","country":"US"}
  }'
```

## Deploy to Azure

```bash
# 1. Authenticate
az login

# 2. Provision infrastructure
cd terraform/azure
terraform init
terraform apply
# Note the function_app_name from the output

# 3. Deploy code (builds TypeScript + uploads ZIP automatically)
cd packages/azure-functions
npm install
func azure functionapp publish <function_app_name> --node
```

## Important architectural notes

### Payment is in-process (single Function App)
All three functions (order, inventory, payment) run in the **same Function App process** on a warm instance. Payment is called via a direct TypeScript function import — no network hop between order and payment processing.

This differs from:
- **AWS version**: `Lambda.InvokeCommand` causes an actual AWS API round-trip (~5–30 ms overhead)
- **Microservices**: HTTP call between containers (~1–5 ms on Docker network)

For a true "separate service" in Azure you would split into 3 separate Function Apps and call Payment via HTTP. This is documented but not implemented here to keep the deployment simple.

### Inventory concurrency (ETag vs DynamoDB TransactWrite)
Cosmos DB atomic transactions only work **within a single partition**. Since each SKU is its own partition (`/sku`), multi-SKU reservations cannot be done in one atomic operation.

Instead, ETag-based optimistic concurrency is used:
1. Read each inventory item + its ETag
2. Write with `IfMatch` condition
3. If 412 (Precondition Failed) → another invocation modified it → treat as "out of stock"

Under heavy concurrent load on the **same SKU**, you will see more `OUT_OF_STOCK` failures here than in the DynamoDB version. This is a real and interesting benchmark data point.

## Environment variables

| Variable | Description | Local default |
|---|---|---|
| `COSMOS_CONNECTION_STRING` | Cosmos DB connection string | Emulator default key |
| `COSMOS_DATABASE_NAME` | Database name | `benchmark` |
| `AZURE_STORAGE_CONNECTION_STRING` | Storage connection string | `UseDevelopmentStorage=true` |
| `ORDER_QUEUE_NAME` | Queue name for order events | `order-events` |
| `PAYMENT_DECLINE_RATE` | Fraction of payments declined (0–1) | `0.05` |
| `PAYMENT_MIN_DELAY_MS` | Min simulated gateway latency | `50` |
| `PAYMENT_MAX_DELAY_MS` | Max simulated gateway latency | `150` |
