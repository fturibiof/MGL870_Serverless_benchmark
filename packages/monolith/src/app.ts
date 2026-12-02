import express from "express";
import { ordersRouter } from "./routes/orders.js";
import { inventoryRouter } from "./routes/inventory.js";

export const app = express();

// --- Middleware ---
app.use(express.json());

// --- Routes ---
app.use("/orders", ordersRouter);
app.use("/inventory", inventoryRouter);

// --- Health check (useful for load balancer probes during benchmarks) ---
app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

// --- Global error handler ---
app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    console.error(err);
    res.status(500).json({ error: "Internal server error." });
  }
);
