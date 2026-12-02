import express from "express";
import { ordersRouter } from "./routes/orders.js";
import { inventoryRouter } from "./routes/inventory.js";

export const app = express();
app.use(express.json());
app.use("/orders", ordersRouter);
app.use("/inventory", inventoryRouter);
app.get("/health", (_req, res) => res.json({ service: "order-service", status: "ok" }));
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error." });
});
