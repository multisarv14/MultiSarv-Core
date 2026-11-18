import cors from "cors";
import express from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";

import type { Db } from "./db.js";
import type { Env } from "./env.js";
import { errorHandler, notFound } from "./errors.js";
import { healthRouter } from "./routes/health.js";
import { notesRouter } from "./routes/notes.js";

/**
 * Sagle routes `/api` khali — Firebase Hosting `/api/**` Cloud Run kade pathavto,
 * mhanun web la CORS lagat nahi. Navin router = ithe ek `app.use`.
 */
export function createApp(deps: { db: Db; env: Pick<Env, "NODE_ENV" | "CORS_ORIGINS"> }) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", true);
  app.use(helmet());
  const origins = deps.env.CORS_ORIGINS.split(",").map((o) => o.trim()).filter(Boolean);
  if (origins.length) app.use(cors({ origin: origins }));
  app.use(express.json({ limit: "1mb" }));
  app.use(pinoHttp({ enabled: deps.env.NODE_ENV !== "test" }));

  app.use("/api/health", healthRouter(deps.db));
  app.use("/api/notes", notesRouter(deps.db));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
