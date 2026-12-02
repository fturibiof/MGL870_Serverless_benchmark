# @mgl870/monolith

Traditional **monolithic** ordering system — one process, one database (PostgreSQL).
Used as the **baseline** in the MGL870 architecture benchmark.

## Architecture

```
HTTP Client
     │
     ▼
 Express App  (single process)
     │
     ├─ POST /orders   → validate → INSERT → log event → 201
     ├─ GET  /orders/:id → SELECT → 200 / 404
     └─ GET  /health   → 200
     │
     ▼
 PostgreSQL (orders table)
```

No queues, no separate services, no cold starts. All logic runs in-process.

## Quick Start (local)

### 1. Start PostgreSQL

```bash
cd packages/monolith
docker compose up postgres -d
```

### 2. Run in dev mode (auto-reload)

```bash
# from monorepo root
npm run dev --workspace=packages/monolith
```

### 3. Or run everything with Docker Compose

```bash
cd packages/monolith
docker compose up --build
```

## API

### `POST /orders`

```json
{
  "customerId": "customer-abc",
  "items": [
    { "sku": "SKU-001", "quantity": 2, "unitPrice": 1500 },
    { "sku": "SKU-002", "quantity": 1, "unitPrice": 3000 }
  ]
}
```

**201 Created:**
```json
{
  "id": "550e8400-...",
  "customerId": "customer-abc",
  "items": [...],
  "totalAmount": 6000,
  "status": "PENDING",
  "createdAt": "2026-11-25T23:00:00.000Z"
}
```

### `GET /orders/:id`

**200 OK** — same shape as above. **404** if not found.

### `GET /health`

```json
{ "status": "ok" }
```

## Environment Variables

| Variable      | Default     | Description              |
|---------------|-------------|--------------------------|
| `PORT`        | `3000`      | HTTP listen port         |
| `DB_HOST`     | `localhost` | PostgreSQL host          |
| `DB_PORT`     | `5432`      | PostgreSQL port          |
| `DB_NAME`     | `orders_db` | Database name            |
| `DB_USER`     | `postgres`  | Database user            |
| `DB_PASSWORD` | `postgres`  | Database password        |

## Benchmark Notes

- Connection pool: 10 connections (`max: 10` in `db.ts`)
- Table has an index on `customer_id` for GET-by-customer queries
- `/health` endpoint is suitable for load-balancer probes
- Event publishing is **in-process logging** (compare with SQS in the serverless variant)
