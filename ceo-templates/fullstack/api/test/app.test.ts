import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { createApp } from "../src/app.js";
import type { Db } from "../src/db.js";

/** DB nako asleli tests — fakt lagnare methods fake. Khari DB tests CI madhe Postgres service var. */
function fakeDb(overrides: Record<string, unknown> = {}) {
  return {
    $queryRaw: vi.fn().mockResolvedValue([{ "?column?": 1 }]),
    note: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: "n1", ...data })),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    ...overrides,
  } as unknown as Db;
}

const env = { NODE_ENV: "test" as const, CORS_ORIGINS: "" };

describe("api", () => {
  it("GET /api/health", async () => {
    const res = await request(createApp({ db: fakeDb(), env })).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("POST /api/notes title nasel tar 400", async () => {
    const db = fakeDb();
    const res = await request(createApp({ db, env })).post("/api/notes").send({ body: "x" });
    expect(res.status).toBe(400);
    expect(db.note.create).not.toHaveBeenCalled();
  });

  it("POST /api/notes note banavto", async () => {
    const res = await request(createApp({ db: fakeDb(), env })).post("/api/notes").send({ title: " Hi " });
    expect(res.status).toBe(201);
    expect(res.body.note).toMatchObject({ id: "n1", title: "Hi", body: "" });
  });

  it("GET /api/notes/:id nasel tar 404", async () => {
    const res = await request(createApp({ db: fakeDb(), env })).get("/api/notes/missing");
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("Note sapadla nahi");
  });

  it("DB error 500 deto, details lapavto", async () => {
    const db = fakeDb({ $queryRaw: vi.fn().mockRejectedValue(new Error("password leaked")) });
    const res = await request(createApp({ db, env })).get("/api/health/db");
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain("password");
  });
});
