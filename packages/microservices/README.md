# @mgl870/microservices

Three-service microservices implementation of the ordering system, used as the **microservices baseline** in the MGL870 architecture benchmark.

## Services

| Service | Port | Database | Responsibility |
|---|---|---|---|
| **order-service** | 3001 | `orders_db` | Orchestrates the full flow; owns orders & inventory |
| **payment-service** | 3002 | `payments_db` | Simulates a payment gateway; records payment outcomes |
| **shipping-service** | 3003 | `shipping_db` | Schedules shipments after payment succeeds |
| **nginx** | 80 | — | API gateway / reverse proxy (single entry point) |

## Architecture

```
Client
  │
  ▼
Nginx :80
  │
  ├── /orders, /inventory  →  order-service :3001
  │                               │
  │                               ├─ [local DB tx] check+reserve inventory
  │                               ├─ [local DB] INSERT order (PENDING)
  │                               │
  │                               ├─ [HTTP POST] payment-service/payments
  │                               │       └─ simulateGateway() → APPROVED / DECLINED
  │                               │
  │                               └─ [HTTP POST] shipping-service/shipments
  │                                       └─ INSERT shipment (SCHEDULED)
  │
  ├── /payments             →  payment-service :3002
  └── /shipments            →  shipping-service :3003
```

## Quick Start

```bash
cd packages/microservices
docker compose up --build
```

## Seed Inventory

```bash
curl -X POST http://localhost/inventory/seed \
  -H "Content-Type: application/json" \
  -d '[{"sku":"ITEM-001","availableQuantity":1000,"unitPrice":1000}]'
```

## Place an Order

```bash
curl -X POST http://localhost/orders \
  -H "Content-Type: application/json" \
  -d '{
    "customerId": "CUST-42",
    "items": [{ "sku": "ITEM-001", "quantity": 1 }],
    "paymentInformation": { "cardNumber": "4111111111111111", "cardHolder": "Jane Doe", "expiryDate": "12/28", "cvv": "123" },
    "shippingAddress": { "street": "123 Main St", "city": "Springfield", "state": "IL", "zipCode": "62701", "country": "US" }
  }'
```

## Design Decisions & Assumptions

1. **Inventory lives in order-service** — inventory is part of the order domain. In a larger system, it could be its own service.
2. **Order-service is the saga orchestrator** — it calls Payment then Shipping sequentially and handles compensations.
3. **Compensation on payment failure** — inventory is restored and order is marked FAILED.
4. **No refund on shipping failure** — if shipping fails after payment is captured, the order is marked FAILED but payment is NOT reversed. A real system would need a refund call.
5. **Shared Postgres, separate databases** — simulates data isolation without running 3 Postgres instances. In production each service would have a fully separate datastore.
6. **No shared code** — all services duplicate types/boilerplate intentionally for independent deployability.
7. **Synchronous HTTP coordination** — by design (as requested). The key benchmark overhead is the extra 2 HTTP round-trips vs. the monolith's in-process calls.

## Environment Variables

| Variable | Default | Service |
|---|---|---|
| `PORT` | 3001/3002/3003 | all |
| `DB_HOST` | `localhost` | all |
| `DB_NAME` | service-specific | all |
| `PAYMENT_SERVICE_URL` | `http://payment-service:3002` | order-service |
| `SHIPPING_SERVICE_URL` | `http://shipping-service:3003` | order-service |
| `PAYMENT_DECLINE_RATE` | `0.05` | payment-service |
| `PAYMENT_MIN_DELAY_MS` | `50` | payment-service |
| `PAYMENT_MAX_DELAY_MS` | `150` | payment-service |
