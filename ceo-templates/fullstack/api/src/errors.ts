import type { ErrorRequestHandler, RequestHandler } from "express";
import { z } from "zod";

/** Route madhun `throw new HttpError(404, "Note sapadla nahi")` — client la `{ error }` milto. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const notFound: RequestHandler = (_req, res) => {
  res.status(404).json({ error: "Route sapadla nahi" });
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({ error: "Chukichi mahiti", issues: err.issues });
    return;
  }
  req.log.error({ err }, "unhandled error");
  res.status(500).json({ error: "Server error" });
};
