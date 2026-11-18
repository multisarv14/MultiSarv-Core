import { Router } from "express";

import type { Db } from "../db.js";

export function healthRouter(db: Db) {
  const r = Router();

  // Cloud Run / load balancer sathi — DB la haat lavat nahi.
  r.get("/", (_req, res) => {
    res.json({ status: "ok" });
  });

  r.get("/db", async (_req, res) => {
    await db.$queryRaw`SELECT 1`;
    res.json({ status: "ok", db: "ok" });
  });

  return r;
}
