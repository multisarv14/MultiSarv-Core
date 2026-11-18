# CEO templates

CEO agent navin project banavto tevha `fullstack/` hach starting code asto. Template swatah ek chalnara project ahe:
tyache sagle checks pass hotat, ani `init.mjs` fakt naav, Firebase project ani Android ID badalto.

| Folder | Stack |
|---|---|
| `fullstack/web` | React 19 + Vite 8 + Tailwind 4 + React Query, Vitest |
| `fullstack/api` | Node 24 + Express 5 + PostgreSQL (Prisma 7 + `pg` adapter), Vitest + Supertest, Dockerfile (Cloud Run) |
| `fullstack/mobile` | Flutter (Android + iOS), `http` |
| `fullstack/CLAUDE.md` | Agent sathi niyam: rachna, DB migrations, checks |
| `fullstack/.github/workflows/ci.yml` | web / api (Postgres service sobat) / mobile checks |

## Navin project

```bash
node ceo-templates/init.mjs --out ../garage-pro --name "Garage Pro" \
  --firebase garage-pro-a1b2 --android-id com.multisarv.garagepro --parts web,api,mobile
```

- `--parts` madhun nako asleli folders kadhli jatat (web nasel tar `firebase.json` nahi; api nasel tar `/api` rewrite nahi).
- Template madhle default: `CEO Template`, `ceo-template-project`, `com.multisarv.ceotemplate` — he shabda template madhe
  dusrya kuthlyahi arthane vapru naka, `init.mjs` te sagle badalto.
- Dart package naav sagalikade `app` ani Android `namespace` `com.multisarv.app` rahto; Play Store sathi `applicationId` badalto.

## Template badalla tar

```bash
cd ceo-templates/fullstack
(cd web && npm run typecheck && npm test && npm run build)
(cd api && npm run typecheck && npm test && npm run build)
(cd mobile && flutter analyze && flutter test)
```

Ani ekda `init.mjs` ne scratch folder madhe project banvun tithe pan he checks chalva.
