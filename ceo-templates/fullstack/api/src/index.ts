import { createApp } from "./app.js";
import { createDb } from "./db.js";
import { loadEnv } from "./env.js";

const env = loadEnv();
const db = createDb(env.DATABASE_URL);
const server = createApp({ db, env }).listen(env.PORT, () => {
  console.log(`api :${env.PORT} (${env.NODE_ENV})`);
});

// Cloud Run SIGTERM pathavto — chalu requests purna karun band.
process.on("SIGTERM", () => {
  server.close(() => void db.$disconnect().finally(() => process.exit(0)));
});
