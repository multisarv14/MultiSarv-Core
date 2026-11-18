# CEO Template

| Folder | Stack | Deploy |
|---|---|---|
| `web/` | React 19 + Vite + Tailwind 4 + React Query | Firebase Hosting |
| `api/` | Node + Express 5 + PostgreSQL (Prisma 7) | Cloud Run (`api`, asia-south1) |
| `mobile/` | Flutter (Android + iOS) | Release AAB / APK |

Web ani api ekach domain var: Hosting `/api/**` Cloud Run `api` kade pathavto (`firebase.json`).
Mobile la `--dart-define=API_URL=https://ceo-template-project.web.app/api`.

## Local

```bash
cd api && cp .env.example .env && npm install && npm run db:deploy && npm run dev   # :8080
cd web && npm install && npm run dev                                                # :5173, /api → :8080
cd mobile && flutter run --dart-define=API_URL=http://10.0.2.2:8080/api
```

## Checks (CI pan hech chalavto)

```bash
cd web && npm run typecheck && npm test && npm run build
cd api && npm run typecheck && npm test && npm run build
cd mobile && flutter analyze && flutter test
```
