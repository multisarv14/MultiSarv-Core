import { Router } from "express";
import { z } from "zod";

import type { Db } from "../db.js";
import { HttpError } from "../errors.js";

/** Udaharan CRUD — navin resource yach padhatine: zod ne input tapasa, mag db. */
const noteInput = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().max(10_000).default(""),
});

export function notesRouter(db: Db) {
  const r = Router();

  r.get("/", async (_req, res) => {
    const notes = await db.note.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
    res.json({ notes });
  });

  r.get("/:id", async (req, res) => {
    const note = await db.note.findUnique({ where: { id: req.params.id } });
    if (!note) throw new HttpError(404, "Note sapadla nahi");
    res.json({ note });
  });

  r.post("/", async (req, res) => {
    const data = noteInput.parse(req.body);
    const note = await db.note.create({ data });
    res.status(201).json({ note });
  });

  r.delete("/:id", async (req, res) => {
    const { count } = await db.note.deleteMany({ where: { id: req.params.id } });
    if (!count) throw new HttpError(404, "Note sapadla nahi");
    res.status(204).end();
  });

  return r;
}
