# CEO runner

Panel → **CEO Agent** (`/ceo`, fakt super admin) madhun dilele commands GitHub Actions madhe chalnara worker.
Mac chalu asaychi garaj nahi. Claude fakt **API key** ne (panel → Claude account).

```
Panel / phone ──ceoCommand / ceoAction──▶ core ──workflow_dispatch──▶ multisarv14/MultiSarv-Core
                                                                       .github/workflows/ceo-task.yml
                                                                       └ runner: CEO_TASK_ID=<id> npm start (ekach task, mag band)
   command → project olkha → repo clone → ceo/<task> branch → claude -p → checks → commit → preview link / APK
   "Deploy" → <branch> pull + merge → checks → push → backend deploy (badallelya files nusar)
   "Web live" / "APK" → production branch varun hosting deploy / release APK
   "Project joda" → GitHub repo vachun setting · "Navin project" → repo + Firebase + code → pahila preview
```

`ceo/<task>` branch GitHub var rahte — pudhcha job ("ajun badal" / approve) tithunach. Claude session core Storage
(`ceo-sessions/`) madhe, mhanun "ajun badal" la agent la adhicha sambhashan athvto. Force push kadhich nahi.

Already asleli `ceo/<task>` branch var pratyek job suru hotana latest production branch **merge** hoti (rebase nahi).
Conflict asel tar Sarvi tyach job madhe sodvte (production cha code thevun); nahi jamla tar merge abort → ticket Hold,
conflicted files chya yadi sobat.

## Projects

Firestore `ceoProjects/{id}` — panel cha dropdown ani `config` (runner sathi). Panel madhun:

- **Asalela repo joda** — `multisarv14` che repos (je ajun jodle nahit) yadit; agent repo vachun `checks`, preview,
  deploy, git baherchya files (`copy`) tharavto.
- **Navin project** — website / web app / mobile / web + mobile, naav ani kalpana. Runner GitHub repo (private),
  Google Cloud project (Organization khali, billing, Firestore asia-south1, Hosting, web / Android app),
  `ceo-templates` varun code, Android keystore (Secret Manager) banavto, `main` var push karto ani pahila version
  banvun preview deto. Backend Firebase (Auth + Firestore) — `api/` (Postgres) nahi.

Suruvaticha seed `projects.json` (12 repos): `npm run seed-projects` (badal kela tar punha).

| `config` field | Kay |
|---|---|
| `github`, `branch` | ithun clone; approve nantar ya branch var merge + push |
| `type`, `context`, `keywords` | project olkhayla — `context` jitka spasht titka barobar |
| `link` | `node_modules` folders — tyanchya parent madhe `npm ci` |
| `copy` | git baherchya files (.env, keystore) — Secret Manager madhun worktree madhe |
| `setup`, `checks` | worktree banlyavar / pratyek badlanantar (fail → preview / deploy nahi) |
| `web.firebaseProject` (`only`, `public`) | preview channel + Web live; `public` = repo madhe firebase.json nasel tar. At 40+ preview channels, those of Closed / Discarded tickets are deleted (`src/channels.ts`); all others are kept |
| `mobile.dir` | Flutter app folder — preview APK + production APK |
| `deploy[]` | `{ when, run }` — badallelya file `when` ne survat hotat tarach `run` |

## Safe deploy (DEV-000168)

16 Dec 2026 la DEV-000167 che navin Firestore rules "Deploy" la lagech live zale, pan tyanchi website "Web live" chi vaat pahat hoti — juni website navin rules var chalali ani tickets disne band zale. Aata:

| Kadhi | Kay hota |
|---|---|
| Preview | Badallele rules / indexes `firebase deploy --dry-run` ne compile (check fail = preview nahi). Mag te **test** database la (`firebase.test.json`) — preview link cha `/test/` navin rules var chalto. Live database la hat nahi. |
| Preview | Sarvi "Manual steps" chi yadi banavto (`manualSteps`: one-time setup, migration, secrets, release order). |
| Deploy approved | Yadi asel tar dialog madhe dakhavto; CEO ne confirm kelyashivay batch suru hot nahi (`ceoConfirmSteps`). |
| Deploy queue | Approved tickets cha project-wise kram (`queuePos` 1..N, `queueReason`; Core `deployQueue.ts`). "Deploy approved" ekada ekach ticket deploy karto, kramane: latest main fetch → `ceo/<task>` rebase → checks → push → backend deploy. Conflict: Sarvi swatah sodavto (donhi baajunche badal thevto), mag checks parat, mag deploy; surakshit nasel tar matra Hold (saral karan). Deploy nantar live check (`liveCheck` URLs, nasel tar live website, 3 prayatna): fail zala tar production aadhichya version la parat (navin rollback commit, force push nahi), backend parat deploy, ticket In Process (changes needed) + karan, pudhcha number. Failing check = Hold. Job chalu asatana navin button dabta yet nahi (`ceoDeployBusy`); owner kram badalu shakto (`ceoQueueMove`). |
| Deploy | Functions + indexes lagech. Rules (`firestore:rules`, `storage`) **thambtat** (`heldDeploy`) — rules badalle, adhichech rules thamble ahet, kinva live rules ani branch vegle asle (hatane badal = drift). Web live pending hote. |
| Web live | Ekach job madhe: indexes → thamblele rules → website. Rules fail tar website pan nahi. |

`firestore:rules` deploy karnarya pratyek command la `firestore:indexes` apoap jodla jato (Firestore madhla `config` juna asla tari).

## Shikne

Pratyek "ajun badal", Deploy ani Radd nantar agent sambhashanatun 0–3 niyam kadhto (`lessons.ts`):
`ceoProjects/{id}/lessons` (tya project che) ani `ceoLessons` (sagalyanna). Pudhchya pratyek command la te system
prompt madhe jatat. Panel → Projects → **CEO kay shikla** — chukicha niyam kadha kinva swatah lihaa.

## Dev Tickets

Dev ticket **CEO Agent** la assign kela ki tyacha title + description ha command (`core/functions/src/tickets.ts`).
Fakt super admin kinva Dev Tickets "assign" permission asnara he karu shakto.

| Ticket var | CEO |
|---|---|
| CEO Agent la assign (kinva raise kartana) | navin task; ticket In Process |
| — | preview tayar → ticket UAT + preview link cha comment |
| Comment `@CEO <badal>` (kinva CEO Agent la mention) | "ajun badal"; ticket parat In Process |
| UAT → Closed | approve: merge + deploy; zala ki "Deployed" comment. Fail → ticket parat In Process |
| Hold | radd (branch kadhto) |
| Hold → In Process | navin task |
| Dusryala assign | preview / adaklela kaam radd |

Ticket cha project id CEO project id peksha vegla asel tar config madhe `ticketProject` (udaharan `garage-guru`).

## Agent vegla (DEV-000231)

Claude, `npm ci` / setup ani checks he bubblewrap sandbox madhe chaltat (`src/sandbox.ts`): GitHub token, Google Cloud
key ani runner che processes tyanna disat nahit; `.git` read-only. Claude chi key matra agent la lagtech.

- Workflow cha "Agent sandbox" step aadhi tapasto (`src/sandbox-check.ts`). Sandbox suru nahi zala tar task
  thambto (failed) — sandbox shivay chalat nahi. Haatane chalavlela runner pan thambto.
- Muddam band karaycha asel tar: repo → Settings → Actions variables → `CEO_SANDBOX=0` (local run: env madhe tech).
- Ajun sandbox baher (credentials sobat): web preview / backend deploy (`firebase.json` che `predeploy` hooks), rules
  check (dry run) ani APK build — he task branch cha code chalavtat. Usage probe (`ceo-usage.yml`) pan sandbox
  shivay chalto (tyat task cha code nahi).

## Job logs (DEV-000232)

Nirnay (CEO): repo **public** ch rahil, paid plan nahi. Mhanun GitHub job log madhe Sarvi chi uttare, commands, command output ani key che akshar chhapat nahit (`src/joblog.ts`);
fakt task id, step ani error type / code. Purn mahiti ticket / task var (panel) disate.

## Ekda setup (zala ahe — 3 Dec 2026)

1. GitHub: `multisarv14` cha fine-grained token (All repositories; Administration, Contents, Pull requests,
   Workflows, Actions, Secrets: read/write).
2. Service account `ceo-agent@multisarv-core`: Organization var Project Creator, Firebase Admin, Service Usage Admin,
   Service Account User; billing account var Billing Account User; multisarv-core var Cloud Datastore User,
   Storage Object Admin, Secret Manager Admin.
3. `multisarv14/MultiSarv-Core` Actions secrets: `CEO_GITHUB_TOKEN`, `GCP_SA_KEY`.
4. Firebase secret: `firebase functions:secrets:set CEO_GITHUB_TOKEN --project multisarv-core`.
5. Workflow ani ha code `multisarv14/MultiSarv-Core` chya `main` var (GitHub `workflow_dispatch` default branch
   varchach workflow chalavto), mag `./deploy.sh core hosting`.

## Mac varun (seed, files, debug)

Service account key `ceo-runner/.secrets/ceo-agent-sa.json` (git madhe nahi). `.env` madhe:

```bash
GOOGLE_APPLICATION_CREDENTIALS=.secrets/ceo-agent-sa.json
```

```bash
npm run seed-projects                 # projects.json → Firestore
npm run upload-file -- --all          # .secrets/files/<GitHub repo naav>/<path> → Secret Manager
npm run route -- "garage app madhe job card la search de"   # fakt project olkh
CEO_TASK_ID=<id> npm start            # ekach task ithe chalva (debug)
```

Job fail / timeout zala tar task "failed" hoto ani GitHub run cha link panel var disto.
