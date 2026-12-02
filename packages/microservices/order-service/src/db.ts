import pg from "pg";
const { Pool } = pg;

export const pool = new Pool({
  host: process.env["DB_HOST"] ?? "localhost",
  port: Number(process.env["DB_PORT"] ?? 5432),
  database: process.env["DB_NAME"] ?? "orders_db",
  user: process.env["DB_USER"] ?? "postgres",
  password: process.env["DB_PASSWORD"] ?? "postgres",
  max: 10,
});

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

    CREATE TABLE IF NOT EXISTS inventory (
      sku                TEXT    PRIMARY KEY,
      available_quantity INTEGER NOT NULL CHECK (available_quantity >= 0),
      unit_price         INTEGER NOT NULL
    );
  `);
}
