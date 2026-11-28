# CEO runner

Panel → **CEO Agent** (`/ceo`, fakt super admin) madhun dilele commands ya Mac var chalnara worker.
Claude Code (`claude -p`) tumchya Claude login ne kaam karto — vegli API key nako.

```
Panel / phone ──ceoCommand──▶ core ceoTasks ◀──listen── runner (ha Mac)
                                                         │ project olkha (context)
                                                         │ ~/.ceo-runner/worktrees/<project>/<task>  (branch ceo/<task>)
                                                         │ claude -p → checks → commit
                                                         │ preview: Hosting channel link / APK link
"Deploy"  ──▶ <remote>/<branch> pull + merge → checks → push → backend deploy (badallelya files nusar)
"Web live" / "APK" ──▶ production branch varun hosting deploy / release APK
```

Tumcha mool checkout (ani tyatle uncommitted badal) kadhihi badlat nahi — sagla kaam vegalya worktree madhe.
Force push kadhich nahi; merge conflict asel tar agent sodvto, nahi sutla tar thambto.

## Suru kara

```bash
cd ceo-runner
npm install
npm start
```

Lagta: Node 23.6+, `claude` login, `firebase login` (core + projects che deploy access),
git push access (SSH), Flutter + Android SDK (mobile projects sathi).
Panel var "Runner online" disla ki tayar. Mac sleep la gela tar commands thambtat — runner punha suru zala ki uchalto.

Ekda: core deploy (`./deploy.sh core`) — `ceoCommand`, `ceoAction`, push trigger ani rules.

## Project kasa olkhto (context)

1. Panel madhe project nivadla tar toch.
2. "Auto" — command madhe ekach project che naav / `keywords` asel tar to.
3. Nahitar Claude (haiku) la sagle projects che `context`, README chi survat ani alikadche commands deun vicharto.
   Khatri 70% peksha kami → panel var "konta project?" vicharto (andaz nahi).

Agent la nehmi tya project cha `context`, ya project var alikade kelele CEO commands ani niyam milto;
repo madhla `CLAUDE.md` Claude Code swatah vachto. "Ajun badal" dila ki tech Claude session `--resume` hoto —
adhicha sagla sambhashan athvto.

Test (kaam nahi, fakt olkh): `npm run route -- "garage app madhe job card la search de"`

## Navin project

`projects.json` madhe entry:

| Field | Kay |
|---|---|
| `repo` | multisarv root pasun path (git repo havi) |
| `remotes`, `branch` | approve nantar ya branch var merge + sagalya remotes var push |
| `type`, `context`, `keywords` | project olkhayla — `context` jitka spasht titka barobar |
| `link` / `copy` | node_modules symlink / git baherchi files (.env.local, keystore) worktree madhe |
| `setup`, `checks` | worktree banlyavar / pratyek badlanantar (fail → deploy nahi) |
| `web.firebaseProject` | preview channel + Web live |
| `mobile.dir` | Flutter app folder — preview APK + production APK |
| `deploy[]` | `{ when, run }` — badallelya file `when` ne survat hotat tarach `run` |

`npm start` punha kela ki panel cha dropdown taja hoto.

## Cloud — Mac shivay (GitHub Actions)

Panel → **Claude account** → **Cloud**. Pratyek command / action la core function `.github/workflows/ceo-task.yml`
suru karto; job ha runner `CEO_TASK_ID` sobat chalavto (ekach task, mag band). Repo GitHub varun clone hoto,
`ceo/<task>` branch GitHub var rahte (pudhcha job — "ajun badal" / approve — tithunach), Claude session core
Storage (`ceo-sessions/`) madhe. Cloud madhe fakt API key (Claude login nahi).

Ekda setup:

1. **GitHub token** (fine-grained): Resource owner `MultiSarv-Main`, repos = MultiSarv-Core + projects che repos;
   permissions **Contents: read/write**, **Actions: read/write**, Metadata: read.
   Fine-grained token fakt *ekach* owner che repos ughdu shakto — `multisarv14/GarageGuru`, `sumit7617/*` sathi
   te repos `MultiSarv-Main` madhe transfer kara (kinva tyanchya owner kadun vegla access).
2. **Service account** (multisarv-core): roles Cloud Datastore User, Storage Object Admin,
   Secret Manager Secret Accessor; ani jya Firebase projects var deploy / preview hoto (noai-17bdc,
   multisarv-core, multisarv-mobileapps…) tithe Firebase Admin + Service Account User. JSON key banva.
3. **GitHub secrets** (MultiSarv-Core → Settings → Secrets → Actions): `CEO_GITHUB_TOKEN`, `GCP_SA_KEY` (JSON).
4. **Firebase secret** (core function ne job suru karayla): `firebase functions:secrets:set CEO_GITHUB_TOKEN --project multisarv-core`
   — core deploy chya adhi.
5. **Git baherchi files** (`copy`: .env.local, key.properties, keystore) Mac varun Secret Manager madhe:
   `npm run upload-file -- --all` (file badalli ki punha).
6. Workflow `main` var asava lagto (GitHub `workflow_dispatch` default branch varchech workflow chalavto), mag `./deploy.sh core hosting`.

Job fail / timeout zala tar task "failed" hoto ani GitHub run cha link panel var disto.

## Claude account (panel tharavto)

CEO page var **Claude account** card:

| Mode | Kay vaparto |
|---|---|
| Mac login | ya Mac cha `claude` login (subscription). `ceo-runner/.env` madhe `CLAUDE_CONFIG_DIR=/Users/<you>/.claude-account-b` dila tar to account. |
| API key | panel madhe takleli key. Core ti Anthropic kade tapasun Google Secret Manager (`CEO_CLAUDE_API_KEY`, multisarv-core) madhe thevto; runner pratyek task la tithun vachto. |

- Mode / key badalli ki pudhchya command pasun lagu — runner restart nako.
- API key mode madhe Mac var Claude login nasla tari chalto. Runner chya Google account la (`firebase login`)
  Secret Manager vachaycha access lagto — project owner la to asto.
- Pratyek command cha Claude kharcha panel var disto.

```bash
CEO_MODEL=opus npm start                      # agent model
CEO_ROUTER_MODEL=haiku                        # project olkhayla (default)
CLAUDE_CODE_USE_VERTEX=1 … npm start          # Google Vertex AI
GOOGLE_APPLICATION_CREDENTIALS=key.json       # firebase login aivaji service account (server var)
```
