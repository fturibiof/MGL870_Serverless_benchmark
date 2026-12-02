import { app } from "./app.js";
import { initDb, pool } from "./db.js";

const PORT = Number(process.env["PORT"] ?? 3003);

async function start() {
  await initDb();
  const server = app.listen(PORT, () => console.log(`shipping-service on :${PORT}`));
  const shutdown = async () => { server.close(async () => { await pool.end(); process.exit(0); }); };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

start().catch(err => { console.error(err); process.exit(1); });
