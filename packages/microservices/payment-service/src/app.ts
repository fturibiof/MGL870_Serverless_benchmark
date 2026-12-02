import express from "express";
import { paymentsRouter } from "./routes/payments.js";

export const app = express();
app.use(express.json());
app.use("/payments", paymentsRouter);
app.get("/health", (_req, res) => res.json({ service: "payment-service", status: "ok" }));
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err); res.status(500).json({ error: "Internal server error." });
});
