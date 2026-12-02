import pg from "pg";
const { Pool } = pg;

export const pool = new Pool({
  host: process.env["DB_HOST"] ?? "localhost",
  port: Number(process.env["DB_PORT"] ?? 5432),
  database: process.env["DB_NAME"] ?? "shipping_db",
  user: process.env["DB_USER"] ?? "postgres",
  password: process.env["DB_PASSWORD"] ?? "postgres",
  max: 10,
});

export async function initDb(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS shipments (
      id               UUID        PRIMARY KEY,
      order_id         TEXT        NOT NULL UNIQUE,
      shipping_address JSONB,
      status           TEXT        NOT NULL DEFAULT 'SCHEDULED',
      created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}
