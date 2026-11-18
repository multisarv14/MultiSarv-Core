# Agent sathi niyam

Ha repo CEO agent ne banavla ani chalavla jato. Badal karnyapurvi ha file purna vacha.

## Rachna

- `web/` — React 19 + Vite + Tailwind 4. Pages `src/pages/`, shared UI `src/components/`, backend calls fakt `src/lib/api.ts` madhun.
  Server data = `@tanstack/react-query` (`useQuery` / `useMutation`), `useEffect` + `fetch` nako. Import alias `@/` = `src/`.
- `api/` — Express 5 + Prisma 7 (PostgreSQL). Sagle routes `/api/...` khali, pratyek resource cha `src/routes/<name>.ts`
  (`notesRouter` sarkha) ani `src/app.ts` madhe `app.use`. Input nehmi `zod` ne tapasa. Errors: `throw new HttpError(status, message)`.
  DB fakt route la dilelya `db` madhun (tests madhe fake karta yeto); `new PrismaClient` dusrikade nako.
- `mobile/` — Flutter. Backend calls fakt `lib/api/api_client.dart` madhun, screens `lib/screens/`, settings `lib/config.dart`.
  Dart package naav `app` (`package:app/...`).

`notes` (api route + web page) he fakt udaharan ahe — navin features tyach padhatine lihaa; project la nako asel tar kadhun taka.

## Database

- Schema `api/prisma/schema.prisma`. Badal kela ki migration file banva ani commit kara:
  `cd api && npm run db:migrate -- --name <short_name>`. Yala Postgres lagto — `api/.env` cha `DATABASE_URL`
  (CEO runner kaam karto tevha ek tatpurta Postgres deto). DB nasel tar migration hatane lihu naka; schema badal ani kaam thambva, karan sanga.
- Juni migration file kadhich badlu naka. Column kadhne / rename = data jau shakto, te commit message madhe spasht liha.

## Checks — commit purvi sagle pass hove

```bash
cd web && npm run typecheck && npm test && npm run build
cd api && npm run typecheck && npm test && npm run build
cd mobile && flutter analyze && flutter test
```

Navin logic la test liha: api — `api/test/` (supertest + fake db), web — `*.test.ts` (vitest), mobile — `mobile/test/`.

## Niyam

- Secrets (`.env`, `key.properties`, keystore, service account) kadhich commit karu naka; navin env var `.env.example` madhe liha.
- Deploy, `git push`, Firebase / Cloud Run commands swatah chalvu naka — te CEO runner Approve nantar karto.
- User-facing text sopa; API errors `{ "error": "..." }` ya shape madhe.
- Dependencies kamit kami; navin package ghetla tar karan commit message madhe.
