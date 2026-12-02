import pg from "pg";
const { Pool } = pg;

export const pool = new Pool({
  host: process.env["DB_HOST"] ?? "localhost",
  port: Number(process.env["DB_PORT"] ?? 5432),
  database: process.env["DB_NAME"] ?? "payments_db",
  user: process.env["DB_USER"] ?? "postgres",
  password: process.env["DB_PASSWORD"] ?? "postgres",
  max: 10,
});

export async function initDb(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS payments (
      id             UUID        PRIMARY KEY,
      order_id       TEXT        NOT NULL,
      card_last4     TEXT        NOT NULL,
      amount         INTEGER     NOT NULL,
      status         TEXT        NOT NULL,       -- APPROVED | DECLINED
      decline_reason TEXT,
      created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_payments_order_id ON payments(order_id);
  `);
}
