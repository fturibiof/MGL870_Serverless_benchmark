import express from "express";
import { shipmentsRouter } from "./routes/shipments.js";

export const app = express();
app.use(express.json());
app.use("/shipments", shipmentsRouter);
app.get("/health", (_req, res) => res.json({ service: "shipping-service", status: "ok" }));
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err); res.status(500).json({ error: "Internal server error." });
});
