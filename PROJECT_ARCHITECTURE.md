# MGL870 E-Commerce Ordering Benchmark — Architecture & Implementation Guide

## 1. General Idea & Benchmark Goal

This project implements the **same e-commerce order-processing domain** across **three distinct software architectures** so they can be benchmarked, stress-tested, and compared on equal footing:

1. **Monolithic Architecture** (`packages/monolith`) — single Node.js/Express process + single PostgreSQL database.
2. **Microservices Architecture** (`packages/microservices`) — three independent containerized services (`order-service`, `payment-service`, `shipping-service`) behind an Nginx API gateway, communicating over HTTP with isolated PostgreSQL databases.
3. **Serverless Architecture** — implemented in two cloud variants:
   - **Azure (active target)** (`packages/azure-functions` + `terraform/azure`) — Azure Functions (Consumption plan), Azure Cosmos DB (Serverless NoSQL), Azure Queue Storage, and Application Insights.
   - **AWS (reference / initial target)** (`packages/lambda-handlers` + `terraform/environments/` + `terraform/modules/`) — AWS Lambda, API Gateway v2 (HTTP API), DynamoDB, SQS (+ DLQ), IAM, and X-Ray.

### What Is Being Compared
By keeping the business rules and API payloads consistent across all three implementations, the benchmark highlights concrete architectural trade-offs:
- **Latency & Overhead:** In-process function calls vs. container-to-container HTTP hops vs. cloud FaaS invocation & cold starts.
- **Concurrency & Data Consistency:** PostgreSQL row-level locking (`SELECT ... FOR UPDATE`) vs. DynamoDB cross-item transactions (`TransactWriteItems`) vs. Cosmos DB ETag-based optimistic concurrency (`IfMatch`).
- **Transaction Scope & Failure Handling:** Single ACID database transaction (monolith) vs. distributed saga with compensating actions (microservices & serverless).
- **Scaling & Resource Economics:** Always-on containers with connection pools vs. scale-to-zero pay-per-execution functions.

---

## 2. Shared Functional Domain & API Contract

Across all three architectures, the system models an e-commerce ordering workflow with **Inventory**, **Orders**, **Payments**, and (in Microservices) **Shipping**.

### Core Workflow (`POST /orders`)
1. **Validate** `customerId`, non-empty `items` (`sku`, positive integer `quantity`), and `paymentInformation`.
2. **Check & Reserve Inventory:** Verify each SKU exists and has sufficient stock, resolve authoritative `unitPrice` (in cents) from the inventory store, and decrement available stock.
3. **Compute Total & Create Order:** Calculate `totalAmount = Σ(quantity × unitPrice)` and persist the order with status `PENDING`.
4. **Process Payment:** Simulate an external payment gateway with configurable latency (`50–150 ms` by default) and configurable failure rate (`5%` by default), plus basic card-number format validation (`>= 13` numeric digits).
5. **Finalize or Compensate:**
   - **If payment is `DECLINED`:** Record the declined payment, restore the reserved inventory quantities, mark the order `FAILED`, and emit/log `OrderFailed`.
   - **If payment is `APPROVED`:** Proceed (or schedule shipment in Microservices), mark the order `PROCESSED`, and emit/log `OrderProcessed`.

### Common API Endpoints
| Endpoint | Purpose |
|---|---|
| `POST /orders` (or `/api/orders` on Azure) | Create & process an order (`201` on `PROCESSED`/`FAILED`, `400` validation error, `422` missing SKU / out of stock) |
| `GET /orders/:id` | Retrieve an order by UUID |
| `GET /inventory` | List all inventory SKUs |
| `GET /inventory/:sku` | Get a single SKU |
| `POST /inventory` | Create or update a single SKU |
| `POST /inventory/seed` | Bulk-seed SKUs for load testing |

### Sample Request Payload (`POST /orders`)
```json
{
  "customerId": "CUST-42",
  "items": [{ "sku": "ITEM-001", "quantity": 1 }],
  "paymentInformation": {
    "cardNumber": "4111111111111111",
    "cardHolder": "Jane Doe",
    "expiryDate": "12/28",
    "cvv": "123"
  },
  "shippingAddress": {
    "street": "123 Main St",
    "city": "Springfield",
    "state": "IL",
    "zipCode": "62701",
    "country": "US"
  }
}
```

---

## 3. Repository Layout

```text
MGL870_Serverless_benchmark/
├── packages/
│   ├── core/                # Pure TypeScript domain core & 25 Vitest unit tests
│   ├── monolith/            # Approach 1: Express + PostgreSQL monolith (Docker)
│   ├── microservices/       # Approach 2: Nginx + 3 Express services + 3 Postgres DBs (Docker)
│   ├── azure-functions/     # Approach 3A: Azure Functions + Cosmos DB + Queue Storage
│   └── lambda-handlers/     # Approach 3B: AWS Lambda handlers + DynamoDB/SQS adapters
├── terraform/
│   ├── azure/               # IaC for Azure Functions + Cosmos DB + Storage + App Insights
│   ├── environments/
│   │   ├── dev/             # IaC for AWS dev/benchmark environment
│   │   └── prod/            # IaC for AWS prod environment
│   └── modules/             # Reusable AWS Terraform modules (api-gateway, dynamodb, iam, lambda, sqs)
├── package.json             # npm workspaces root
├── tsconfig.base.json       # Shared TypeScript compiler settings
└── vitest.config.ts         # Vitest configuration
```

---

## 4. Original Domain Core (`packages/core`)

Before adding the three runnable implementations, the repository started with a **Clean / Hexagonal Architecture** domain package (`@mgl870/core`):
- `src/entities/order.ts`: `Order`, `OrderItem`, `OrderStatus` (`"PENDING" | "PROCESSED" | "FAILED"`), `OrderValidationError`, pure validation helpers, `calculateTotalAmount`, and `createOrder` factory.
- `src/ports/order-repository.ts` & `src/ports/event-publisher.ts`: Secondary port interfaces (`OrderRepository`, `EventPublisher`).
- `src/use-cases/create-order.ts`: `CreateOrderUseCase` orchestrating validation, persistence, and event publication.
- `test/create-order.spec.ts`: 25 Vitest unit tests using `InMemoryOrderRepository` and `InMemoryEventPublisher`.

> **Note:** The runnable implementations (`monolith`, `microservices`, `lambda-handlers`, `azure-functions`) intentionally duplicate lightweight types and validation locally rather than importing `@mgl870/core`, so each container or cloud artifact remains self-contained and easy to deploy independently.

---

## 5. Approach 1: Monolithic Architecture (`packages/monolith`)

### Overview
A single always-on Node.js/Express HTTP server connected to a single PostgreSQL 16 database. All domain logic (orders, inventory reservation, payment simulation) runs inside **one process** and **one ACID transaction**.

### Architecture Diagram
```text
Client
  │
  ▼  HTTP (:3000)
Express Monolith (Node.js 22)
  ├── /orders     (orders.ts) ──► in-process await processPayment() (payment.ts)
  ├── /inventory  (inventory.ts)
  └── /health
  │
  ▼  TCP Pool (pg, max: 10)
PostgreSQL 16 (orders_db)
  ├── orders     (id, customer_id, items JSONB, total_amount, status, shipping_address JSONB, created_at)
  ├── inventory  (sku PK, available_quantity >= 0, unit_price)
  └── payments   (id, order_id FK, card_last4, amount, status, decline_reason, created_at)
```

### Key Implementation Details
- **Database Initialization (`src/db.ts`):** `initDb()` runs `CREATE TABLE IF NOT EXISTS` on startup with a `pg` connection pool (`max: 10`).
- **Transaction & Concurrency (`src/routes/orders.ts`):**
  1. Opens a transaction (`BEGIN`).
  2. Queries each SKU with `SELECT ... FROM inventory WHERE sku = $1 FOR UPDATE` (pessimistic row lock) and decrements `available_quantity`.
  3. Inserts the order as `PENDING`.
  4. Awaits `processPayment()` (`src/payment.ts`) **while the PostgreSQL transaction and `FOR UPDATE` locks are still open**.
  5. Inserts the `payments` row (`APPROVED` or `DECLINED`), updates `orders.status` to `PROCESSED` or `FAILED`, restores `inventory` if declined, and runs `COMMIT`.
  6. Logs `OrderProcessed` or `OrderFailed` as JSON to `stdout` (no external queue).
- **Benchmark Characteristic:** Zero inter-service network latency, but holding `FOR UPDATE` row locks across the `50–150 ms` payment simulation creates lock contention when concurrent requests target the same SKU.

### Deployment (`packages/monolith/docker-compose.yml`)
- Multi-stage `Dockerfile` (builds TypeScript via monorepo root `npm ci` + `npm run build --workspace=packages/monolith`, then runs `node packages/monolith/dist/server.js`).
- Runs `postgres` (`5432`) and `monolith` (`3000`).

---

## 6. Approach 2: Microservices Architecture (`packages/microservices`)

### Overview
Splits the application into **three independently built and deployed Dockerized Node.js/Express services** behind an **Nginx reverse proxy**, communicating via **synchronous HTTP (`fetch`)** without a message broker.

### Architecture Diagram
```text
Client
  │
  ▼  HTTP (:80)
Nginx API Gateway (nginx.conf)
  ├── /orders, /inventory ──► order-service (:3001)     ──► PostgreSQL (orders_db: orders, inventory)
  │                              │
  │                              ├── HTTP POST /payments ──► payment-service (:3002)  ──► PostgreSQL (payments_db: payments)
  │                              └── HTTP POST /shipments ─► shipping-service (:3003) ──► PostgreSQL (shipping_db: shipments)
  ├── /payments           ──► payment-service (:3002)
  └── /shipments          ──► shipping-service (:3003)
```

### Services
| Service | Port | Database | Responsibility |
|---|---|---|---|
| `order-service` | `3001` | `orders_db` | Saga orchestrator; owns `orders` and `inventory` tables; calls `payment-service` and `shipping-service` over HTTP |
| `payment-service` | `3002` | `payments_db` | Simulates external payment gateway (`simulator.ts`, 50–150 ms, 5% decline); stores payment records |
| `shipping-service` | `3003` | `shipping_db` | Schedules shipments (`SCHEDULED` status) in `shipments` table; `GET /shipments/:orderId` |
| `nginx` | `80` | — | Single HTTP entry point routing `/orders`, `/inventory`, `/payments`, `/shipments`, and `/health` |

### Key Implementation Details & Saga Flow (`order-service/src/routes/orders.ts`)
1. **Phase 1 (Local DB Transaction):** Locks `inventory` rows (`FOR UPDATE`), decrements stock, inserts order as `PENDING`, and **commits immediately** (locks are released *before* calling downstream services).
2. **Phase 2 (HTTP → `payment-service`):** Sends `POST /payments`. If declined (`402` or error), executes compensating SQL queries to restore `inventory` and marks the order `FAILED`.
3. **Phase 3 (HTTP → `shipping-service`):** Sends `POST /shipments`. If shipping fails, marks the order `FAILED` (note: payment refund is not implemented and is documented as an explicit scope boundary).
4. **Phase 4:** Updates order status to `PROCESSED` and returns `201` with `paymentId` and `shipmentId`.

### Design Decisions & Assumptions
- **Inventory inside `order-service`:** Avoids a fourth container and a third inter-service HTTP hop for every order.
- **Single PostgreSQL container, 3 logical databases (`init-dbs.sql`):** Provides schema/data isolation (`orders_db`, `payments_db`, `shipping_db`) without the RAM overhead of running three separate Postgres containers locally.
- **No shared internal packages:** Each service has its own `package.json`, `tsconfig.json`, and standalone `Dockerfile`.

---

## 7. Approach 3: Serverless Architecture

Two cloud implementations exist in the repository: **Azure Functions + Cosmos DB** (currently selected for student-credit deployment) and **AWS Lambda + DynamoDB + SQS** (original reference target).

### 7A. Azure Serverless (`packages/azure-functions` + `terraform/azure`)

#### Architecture Diagram
```text
Client
  │
  ▼  HTTPS (/api/*)
Azure Linux Function App (Node.js 22, Consumption Plan Y1)
  ├── order-function.ts      (POST /api/orders, GET /api/orders/{id})
  │      │
  │      ├──► Cosmos DB (Serverless): orders (/id), inventory (/sku)
  │      ├──► in-process call ──► payment-function.ts ──► Cosmos DB: payments (/orderId)
  │      └──► Azure Queue Storage (order-events, base64 JSON)
  ├── inventory-function.ts  (GET/POST /api/inventory, POST /api/inventory/seed)
  └── payment-function.ts    (also exposed at POST /api/payments/process for direct testing)
```

#### Key Implementation Details
- **Programming Model:** Azure Functions v4 Node.js model (`index.ts` registers all 7 HTTP routes with `authLevel: "anonymous"`).
- **Connection Reuse (`src/adapters/cosmos-client.ts`):** Uses a module-level singleton `CosmosClient` reused across warm function invocations.
- **Inventory Concurrency (`src/adapters/cosmos-inventory-repository.ts`):**
  - Cosmos DB transactions only span a single partition key, whereas `inventory` is partitioned by `/sku`.
  - Therefore, `reserveInventory()` reads each SKU + its `etag`, validates stock, and performs conditional `replace()` calls with `{ accessCondition: { type: "IfMatch", condition: etag } }`.
  - Under heavy concurrency on the same SKU, `412 Precondition Failed` responses are caught and mapped to `OUT_OF_STOCK` (`422`), demonstrating a real NoSQL concurrency trade-off vs. PostgreSQL `FOR UPDATE` and DynamoDB `TransactWriteItems`.
- **In-Process Payment Call:** Because all functions are hosted in one Function App (`mgl870-dev-func`), `order-function.ts` imports and calls `processPayment()` directly rather than making an HTTP call—eliminating inter-function network latency.
- **Azure Infrastructure (`terraform/azure/main.tf`):**
  - Provisions Resource Group (`mgl870-dev-rg`), Storage Account + `order-events` Queue, Cosmos DB (`EnableServerless`, optional `free_tier_enabled`), `benchmark` SQL database + 3 containers (`orders`, `inventory`, `payments`), Log Analytics + Application Insights, Consumption Service Plan (`Y1`), and Linux Function App (`node_version = "22"`).
  - Uses `backend "local" {}` for zero-setup state management.
- **Local Testing Support:** Configured in `local.settings.json` to run locally with Azure Functions Core Tools (`func start`), Azurite (Storage Queue emulator), and the Azure Cosmos DB Emulator.

---

### 7B. AWS Serverless (`packages/lambda-handlers` + `terraform/`)

#### Architecture Diagram
```text
Client
  │
  ▼  HTTPS
API Gateway v2 (HTTP API, payload 2.0)
  ├── POST /orders, GET /orders/{id} ──► order-handler Lambda
  │                                        ├── DynamoDB: orders, inventory (TransactWriteCommand)
  │                                        ├── Lambda.InvokeCommand (sync) ──► payment-handler Lambda ──► DynamoDB: payments
  │                                        └── SQS SendMessage ──► order-events queue (+ DLQ)
  └── GET/POST /inventory*           ──► inventory-handler Lambda ──► DynamoDB: inventory
```

#### Key Implementation Details
- **Bundling (`packages/lambda-handlers/build.mjs`):** Uses `esbuild` to bundle each handler (`order-handler.ts`, `inventory-handler.ts`, `payment-handler.ts`) into a single `.mjs` file and packages them into `dist/*.zip`, excluding `@aws-sdk/*` (provided by Node.js 22 Lambda runtime).
- **Atomic Multi-SKU Reservation (`src/adapters/dynamo-inventory-repository.ts`):** Uses DynamoDB `TransactWriteCommand` with `ConditionExpression: "availableQuantity >= :qty"` across multiple SKUs.
- **Lambda-to-Lambda Invocation (`src/adapters/lambda-payment-client.ts`):** `order-handler` invokes the non-public `payment-handler` synchronously via `InvokeCommand` (`InvocationType: "RequestResponse"`), adding real AWS Lambda orchestration overhead (~5–30 ms) and potential second-function cold starts.
- **Terraform (`terraform/modules/*`, `terraform/environments/{dev,prod}`):** Modular AWS IaC (`api-gateway`, `dynamodb`, `iam`, `lambda`, `sqs`) with least-privilege IAM roles, X-Ray active tracing, CloudWatch log groups, and `provisioned_concurrency = 0` in `dev` for cold-start benchmarking.

---

## 8. Side-by-Side Architecture Comparison

| Dimension | Monolith | Microservices | Serverless (Azure) | Serverless (AWS) |
|---|---|---|---|---|
| **Compute Unit** | 1 Express container | 3 Express containers + Nginx | 1 Function App (Consumption `Y1`) | 3 independent Lambda functions |
| **Database** | 1 PostgreSQL DB (3 tables) | 1 Postgres container, 3 isolated DBs | Cosmos DB Serverless (3 containers) | 3 DynamoDB tables (`PAY_PER_REQUEST`) |
| **Order → Payment** | In-process `await` | HTTP `POST /payments` | In-process `await` (shared Function App) | `Lambda.InvokeCommand` (sync RPC) |
| **Shipping Step** | Not separate (address stored on order) | Separate `shipping-service` via HTTP | Address stored on order | Address stored on order |
| **Inventory Locking** | SQL `SELECT ... FOR UPDATE` | SQL `SELECT ... FOR UPDATE` | Cosmos DB ETag `IfMatch` (`412` on race) | DynamoDB `TransactWriteCommand` |
| **Lock Duration** | Held across payment gateway delay | Released before payment HTTP call | Optimistic (no lock held) | Optimistic/atomic at write time |
| **Domain Events** | `console.log` JSON | `console.log` JSON | Azure Storage Queue (`order-events`) | Amazon SQS + DLQ (`order-events`) |
| **Cold Starts** | None | None | Yes (Consumption plan scale-from-zero) | Yes (`provisioned_concurrency = 0`) |
| **Observability** | Container `stdout` | Container `stdout` | Application Insights + Log Analytics | CloudWatch Logs + AWS X-Ray |

---

## 9. Current Status & Suggested Next Steps

### Completed
- Domain core (`@mgl870/core`) + 25 passing Vitest unit tests.
- Runnable Dockerized **Monolith** (`packages/monolith`).
- Runnable Dockerized **Microservices** (`packages/microservices`) with Nginx, Order, Payment, and Shipping.
- **Azure Serverless** code (`packages/azure-functions`) + Terraform (`terraform/azure`) ready for `terraform apply` and `func azure functionapp publish`.
- **AWS Serverless** code (`packages/lambda-handlers`) + modular Terraform (`terraform/`).

### Gaps / Future Work for Benchmarking
1. **Deploy & Smoke-Test Azure:** Run `terraform apply` in `terraform/azure` and publish `packages/azure-functions`.
2. **Load-Testing Harness:** Add a unified benchmark script (e.g., **k6** or **Artillery**) targeting identical workloads (cold start, steady-state throughput, high-concurrency same-SKU contention, and payment-failure compensation) across Monolith, Microservices, and Azure Functions.
3. **Optional Feature Parity Enhancements:**
   - Add a Shipping step or queue consumer in Serverless (consuming `order-events` from Azure Queue Storage / SQS) to benchmark asynchronous event-driven fulfillment.
   - Add payment refund compensation in Microservices if `shipping-service` fails after payment approval.
