# Project Registry

The Project Registry is a live technical picture of every Core project: its Google Cloud and Firebase projects, apps, hosting, databases, GitHub repos, Play and App Store listings, and domains. This note covers DEV-000080 to DEV-000106 (PR-01 to PR-27).

## 1. Architecture (PR-01)

```
Admin panel (/registry/*)  ──callable──▶  core functions (asia-south1)
                                               │  reads only
  regIntegrations / regConnect / regTest       ├─▶ Google Cloud + Firebase REST APIs  (service-account key)
  regSyncNow ─▶ reg_syncRuns doc               ├─▶ Google Play Android Publisher      (same key)
  regScheduledSync (every 6 h) ─▶ same         ├─▶ GitHub REST API                    (fine-grained token / App)
  onRegSyncRun (trigger, 9 min) ──────────────▶├─▶ App Store Connect API              (.p8 key, ES256 JWT)
  regGithubWebhook (HMAC) ─▶ reg_webhooks ─▶ onRegWebhook
                                               └─▶ RDAP (IANA bootstrap) for domain expiry
  Secrets ─▶ Google Secret Manager (REG_GCP_KEY, REG_GITHUB, REG_GITHUB_WEBHOOK, REG_ASC)
```

- **Read-only.** Adapters only use GET and list calls. The one exception is Play, which needs an *edit* to read tracks. That edit is always deleted and never committed.
- **No sync inside a request.** Connect, Sync now and the 6-hourly schedule only create a `reg_syncRuns` document. The `onRegSyncRun` trigger does the work in the background with a 9-minute timeout.
- **Partial success.** When one API is disabled or denied, sync keeps going. The run is marked `partial`, and each failing part is listed with the exact Google or GitHub message.
- **No guessed data.** Every value carries a data status:
  - Verified
  - Not Connected
  - Permission Denied
  - Sync Failed
  - Not Available
  - Not Published

  If the integration is disconnected, old data is shown as Not Connected, never as Verified.

## 2. Collections (PR-03)

Clients cannot read or write any of these collections directly: the Firestore rules default to deny. All access goes through the callables.

| Collection | ID | Contents |
|---|---|---|
| `reg_integrations` | provider (`gcp`, `github`, `play`, `asc`) | status, summary (account, key id, last 4 of token), `secretRef {name, version}`, who connected it and when, lastTest/lastSync/lastSuccess, lastError |
| `reg_resources` | `provider_type_hash(externalId)` | type, externalId, name, parent (GCP project id), metadata, dataStatus, statusDetail, firstSeen/lastFetched/lastSuccess, fingerprint, removed |
| `reg_mappings` | resource id | coreProjectId, suggestedProjectId, status (mapped / suggested / pending / ignored), mappedBy (auto / admin), reason |
| `reg_deployments` | hash(provider:key) | Hosting releases: resourceId, version, status, type, actor, at |
| `reg_activities` | hash(provider:key), or auto id for system events | commit, pullRequest, actionsRun, deploy, storeRelease, mapping, integration, sync, error |
| `reg_syncRuns` | auto | provider, trigger, status (queued → running → done / partial / failed), fetched, changed, errors, attempt |
| `reg_webhooks` | GitHub delivery id | event, payload, processed. Created with `create()`, so a replayed delivery is a no-op |

Every ID is derived from the provider's own ID, so repeated syncs update the same document and never create duplicates. A resource that a provider stops returning is marked `removed`; it is not deleted.

### Setup checklist (DEV-000244)

The first Registry tab lists every Core project with 14 setup items, each **Done**, **Missing**, **Not applicable** or **Not checked**. The rules are in `functions/src/registryChecklist.ts`:

- *Done* needs data. *Missing* needs a source that was really read. Anything else is *Not checked*.
- The chat group is a stored link (`reg_checklist/{projectId}.chatId`): set when a new project gets its group, or by a super admin with `regChatLink`. A same-named group is only a hint.
- *Firebase apps in one project* needs web, Android and iOS (mark *Not applicable* for a project that has no such app).
- A super admin can enter an item by hand (`regChecklistSet`, stored in `reg_checklist/{projectId}`). A hand entry never replaces a *Done* found automatically, except *Not applicable*. *Done* needs a note.
- Database, web, domain and app items show *Not checked* until Google Cloud has been synced once with this version.

## 3. Mapping rules (PR-15 to PR-17)

1. A GCP project whose ID equals a Core project's `firebase.projectId` (or its slug) is **mapped automatically**.
2. Apps, hosting sites and databases inside that GCP project inherit its mapping.
3. A repo whose name equals a mapped Firebase project ID or a Core slug is mapped automatically. The comparison ignores case, `-`, `_` and `.`.
4. If a package name, bundle ID, URL or domain contains a project slug, the resource is only **suggested**. An admin must accept it.
5. Everything else stays **pending**.
6. A mapping set by an admin (link or ignore) is never changed by automatic mapping. *Unlink* hands the resource back to automatic mapping.

Naming mismatch warnings are raised when:

- a project has a repo but no Firebase project,
- a project has a Firebase project but no repo, or
- the repo and Firebase names differ.

## 4. Access (PR-02)

- Sidebar: **Project Registry** → Dashboard, All Projects, Pending Mappings, Integrations, History. The 360° view opens from All Projects.
- **Viewing** requires a super admin, or the Module Access permission `projectRegistry: view`.
- **Changes** are super admin only. Changes are connect, test, sync, disconnect, webhook secret and mapping. The server enforces this with `requireSuper`.

## 5. Security review (PR-26)

| Check | Result |
|---|---|
| Secrets in the browser | A credential is sent to the server only once, in `regConnect`. It is tested first and stored only if the test passes. It is never returned: Firestore holds only the secret name and version. |
| Secrets at rest | Stored in Google Secret Manager. Older versions are destroyed when a new key is saved, and Disconnect destroys all of them. |
| Logging | Credential values are never logged. Errors carry only the provider's message. |
| Least privilege | GCP: viewer roles only. GitHub: classic tokens with write scopes (`repo`, `admin:*`, `write:*`, `delete_repo`, `workflow`) are refused, and a fine-grained read-only token or App is recommended. Play: View app information. ASC: Developer role. |
| Webhook | HMAC-SHA256 is checked with `timingSafeEqual`, and the delivery ID must be unique (`create()`). An invalid signature gets 401; a missing secret gets 503. |
| Authorization | Every callable checks the caller. The viewer/editor split is covered by the tests below. |
| Input | Provider names are allow-listed, resource IDs are regex-checked, and project IDs must exist. |
| Rate limits | Retries with backoff on HTTP 429 and 5xx. GitHub `x-ratelimit-reset` is respected. |

## 6. Test report (PR-27)

- **Unit tests, 10/10.** Auto-mapping by Firebase ID, child inheritance, repo matching that ignores case and `-`/`_`, suggest-only for packages, pending, mismatch warnings, apex domains.
- **Emulator end-to-end, 27/27.**
  - Not signed in, no module, and viewer-cannot-edit (map, connect, sync) are all refused.
  - Bad GitHub token and bad GCP key are rejected without being saved, and unknown providers are refused.
  - The integration list contains no secret values.
  - Admin link, link to an unknown project, bad resource ID, and ignore all behave correctly. The mapping is stored as `admin`.
  - The project list, 360° view, dashboard counts and mismatches are correct.
  - After Disconnect, data shows as Not Connected.
  - History filters work, including attributing an activity to a project through its mapping.
  - A webhook with a bad signature is refused, and audit log entries are written.
- **Live read-only smoke test of the GCP adapter**, run with the CEO service account:
  - Read 16 projects, 12 Firebase apps, 16 hosting sites, 7 databases, 3 custom domains and 43 deploy activities.
  - Billing and functions were read where the account has access. Example: multisarv-core has 94 functions.
  - Disabled APIs are reported per project as warnings and do not stop the sync.
- **RDAP live test.** multisarv.com expires on 2027-08-01 (registrar GoDaddy).
- **Not yet tested against live data:** GitHub, Play and App Store Connect. These need the credentials below.

## 7. One-time setup

1. **Secret Manager** (project multisarv-core). Give the Cloud Functions service account *Secret Manager Admin*, or create the secrets `REG_GCP_KEY`, `REG_GITHUB`, `REG_GITHUB_WEBHOOK` and `REG_ASC` yourself and grant *Secret Version Manager* and *Secret Accessor* on them. If this permission is missing, Connect shows the exact step instead of failing silently.
2. **Google Cloud:** a service account JSON key with Browser, Firebase Viewer, Cloud Functions Viewer, Cloud SQL Viewer and Cloud Datastore Viewer on each project, plus Billing Account Viewer.
3. **Play:** invite that service account's email in Play Console with *View app information*.
4. **GitHub:** a fine-grained read-only token or App, for multisarv14. Then use *Set up webhook* and paste the URL and secret into GitHub.
5. **App Store Connect** (optional): an API key with the Developer role.
