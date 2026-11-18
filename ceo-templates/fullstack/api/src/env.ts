import { z } from "zod";

/** Sagle env vars ithech tapasle jatat — chukla tar server suruch hot nahi. */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(8080),
  DATABASE_URL: z.string().min(1, "DATABASE_URL lagto"),
  /** Comma ne vegle origins; rikama = fakt same-origin (Firebase Hosting rewrite). */
  CORS_ORIGINS: z.string().default(""),
});

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Env chukla: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join(", ")}`);
  }
  return parsed.data;
}
