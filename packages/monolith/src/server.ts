import { app } from "./app.js";
import { initDb, pool } from "./db.js";

const PORT = Number(process.env["PORT"] ?? 3000);

async function start() {
  await initDb();
  console.log("Database ready.");

  const server = app.listen(PORT, () => {
    console.log(`Monolith listening on port ${PORT}`);
  });

  // Graceful shutdown
  const shutdown = async () => {
    console.log("Shutting down...");
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

start().catch((err) => {
  console.error("Failed to start:", err);
  process.exit(1);
});
