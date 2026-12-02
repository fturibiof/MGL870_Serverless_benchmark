import pg from "pg";

const { Pool } = pg;

export const pool = new Pool({
  host: process.env["DB_HOST"] ?? "localhost",
  port: Number(process.env["DB_PORT"] ?? 5432),
  database: process.env["DB_NAME"] ?? "orders_db",
  user: process.env["DB_USER"] ?? "postgres",
  password: process.env["DB_PASSWORD"] ?? "postgres",
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 2_000,
});

/**
 * Creates the orders table if it doesn't exist.
 * Run once on startup — no migration framework needed for a benchmark.
 */
export async function initDb(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS orders (
      id               UUID        PRIMARY KEY,
      customer_id      TEXT        NOT NULL,
      items            JSONB       NOT NULL,
      total_amount     INTEGER     NOT NULL,
      status           TEXT        NOT NULL DEFAULT 'PENDING',
      shipping_address JSONB,
      created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON orders(customer_id);

    -- Inventory: one row per SKU, tracks available stock and catalogue price
    CREATE TABLE IF NOT EXISTS inventory (
      sku                TEXT    PRIMARY KEY,
      available_quantity INTEGER NOT NULL CHECK (available_quantity >= 0),
      unit_price         INTEGER NOT NULL   -- price in cents
    );

    -- Payment record linked to each order
    CREATE TABLE IF NOT EXISTS payments (
      id         UUID        PRIMARY KEY,
      order_id   UUID        NOT NULL REFERENCES orders(id),
      card_last4 TEXT        NOT NULL,
      amount     INTEGER     NOT NULL,
      status     TEXT        NOT NULL,   -- 'APPROVED' | 'DECLINED'
      decline_reason TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_payments_order_id ON payments(order_id);
  `);
}
