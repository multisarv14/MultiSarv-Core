import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// Local la `.env` madhun; Cloud Run / CI madhe env var adhich set asto.
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // `prisma generate` la DB lagat nahi — URL nasel tari chalto.
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
