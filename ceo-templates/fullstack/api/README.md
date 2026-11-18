# api

Node + Express 5 + PostgreSQL (Prisma 7). Sagle routes `/api` khali.

```bash
cp .env.example .env        # DATABASE_URL bhara
npm install
npm run db:deploy           # migrations
npm run dev                 # http://localhost:8080/api/health
npm test
```

| Command | Kay |
|---|---|
| `npm run db:migrate -- --name <kay>` | schema badalla ki navin migration (local DB lagto) |
| `npm run db:deploy` | sagle migrations DB var (deploy step) |
| `npm run build` | `dist/` — Cloud Run image hech chalavto |

Deploy: `Dockerfile` → Cloud Run service `api` (region `asia-south1`). `DATABASE_URL` Secret Manager madhun.
