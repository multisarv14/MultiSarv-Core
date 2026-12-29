/**
 * Project Registry — Core projects (NOAI, SocietySarv, …) che technical chitra: GCP / Firebase,
 * GitHub, Play, App Store, domains. Data FAKT providers kadun (read-only); kahi andaj nahi.
 *
 * Collections (client la thet access nahi — rules default deny; sagle ya callables madhun):
 *   reg_integrations/{provider}   status, secretRef (secret kadhich nahi), lastSync, lastError
 *   reg_resources/{id}            id = provider_type_externalId → duplicate nahi
 *   reg_mappings/{resourceId}     coreProjectId, mappedBy auto/admin, status mapped/suggested/pending/ignored
 *   reg_deployments/{key}         hosting releases
 *   reg_activities/{key}          commits, runs, deploys, store, mapping / integration / sync (system)
 *   reg_syncRuns/{id}             queued → running → done / partial / failed (trigger madhe chalto)
 *   reg_webhooks/{deliveryId}     GitHub delivery (create() → replay / duplicate nahi)
 *
 * Secrets Google Secret Manager madhe (`REG_*`, multisarv-core). Firestore madhe fakt naav + version.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import { GoogleAuth } from "google-auth-library";
import { logger } from "firebase-functions";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { onRequest } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";

import { isBuiltIn } from "./projects.js";
import { buildChecklist, CHECKLIST_KEYS, type ChecklistKey, type ManualEntry } from "./registryChecklist.js";

import {
  apexOf,
  parseGcpKey,
  ProviderError,
  rdapExpiry,
  syncAsc,
  syncGcp,
  syncGithub,
  syncPlay,
  testAsc,
  testGcp,
  testGithub,
  type AscCreds,
  type DataStatus,
  type Found,
  type FoundActivity,
  type GithubCreds,
  type ResourceType,
  type SyncResult,
} from "./registryProviders.js";
import { writeProjectChatGroup } from "./chat.js";
import { chatGroupChecks } from "./projectChat.js";
import { audit, callable, db, fail, FieldValue, hasModule, isSuperRole, loadAdmin, now, projectAllowed, requireSuper, requireSuperForProject } from "./shared.js";

export const PROVIDERS = ["gcp", "github", "play", "asc"] as const;
type Provider = (typeof PROVIDERS)[number];

const C = {
  integrations: db.collection("reg_integrations"),
  resources: db.collection("reg_resources"),
  mappings: db.collection("reg_mappings"),
  deployments: db.collection("reg_deployments"),
  activities: db.collection("reg_activities"),
  runs: db.collection("reg_syncRuns"),
  webhooks: db.collection("reg_webhooks"),
  /** DEV-000244: hand-entered checklist items, one doc per Core project. */
  checklist: db.collection("reg_checklist"),
};

// ── Access ───────────────────────────────────────────────────────────

/** Pahne: super admin kinva Module Access "projectRegistry: view". Badal: fakt super admin. */
async function requireView(req: Parameters<typeof requireSuper>[0]) {
  const uid = req.auth?.uid;
  if (!uid) fail("unauthenticated", "signIn");
  const me = await loadAdmin(uid!);
  if (!hasModule(me, "projectRegistry", "view")) fail("permission-denied", "regNoAccess");
  return { uid: uid!, me: me! };
}

// ── Secret Manager ───────────────────────────────────────────────────

const SECRET: Record<Provider | "githubWebhook", string> = {
  gcp: "REG_GCP_KEY",
  play: "REG_GCP_KEY", // Play tech service account vaparto
  github: "REG_GITHUB",
  githubWebhook: "REG_GITHUB_WEBHOOK",
  asc: "REG_ASC",
};
const gauth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
const coreProject = () => process.env.GCLOUD_PROJECT ?? process.env.GOOGLE_CLOUD_PROJECT ?? "multisarv-core";
const smUrl = (name: string, suffix = "") => `https://secretmanager.googleapis.com/v1/projects/${coreProject()}/secrets/${name}${suffix}`;

/** Secret Manager chi permission nasli tar spasht setup step (status Permission Denied). */
function secretSetupError(name: string, status: number, op: string): never {
  const sa = `${process.env.K_SERVICE ? "the Cloud Functions service account" : "the functions service account"}`;
  throw new ProviderError(
    "permissionDenied",
    `Secret Manager ${op} failed (${status}). One-time setup in Google Cloud Console → Security → Secret Manager (project ${coreProject()}): create secret "${name}" and give ${sa} the roles "Secret Manager Secret Version Manager" and "Secret Manager Secret Accessor" on it.`,
  );
}

async function sm(url: string, method = "GET", body?: unknown) {
  const client = await gauth.getClient();
  return client.request<Record<string, unknown>>({ url, method: method as "GET", data: body, validateStatus: () => true });
}

/** Navin version lihito (secret nasel tar banvto), juni versions destroy. Value kadhich log nahi. */
async function putSecret(name: string, value: string): Promise<string> {
  const add = () => sm(smUrl(name, ":addVersion"), "POST", { payload: { data: Buffer.from(value, "utf8").toString("base64") } });
  let res = await add();
  if (res.status === 404) {
    const created = await sm(`https://secretmanager.googleapis.com/v1/projects/${coreProject()}/secrets?secretId=${name}`, "POST", { replication: { automatic: {} }, labels: { owner: "project-registry" } });
    if (created.status >= 300 && created.status !== 409) secretSetupError(name, created.status, "create");
    res = await add();
  }
  if (res.status >= 300) secretSetupError(name, res.status, "write");
  const version = String(res.data.name);
  await destroyOld(name, version);
  return version.split("/").pop()!;
}

async function destroyOld(name: string, keep: string | null) {
  const list = await sm(`${smUrl(name, "/versions")}?filter=state:ENABLED`);
  if (list.status >= 300) return;
  for (const v of (list.data.versions as { name: string }[] | undefined) ?? []) {
    if (v.name !== keep) await sm(`https://secretmanager.googleapis.com/v1/${v.name}:destroy`, "POST", {});
  }
}

const cache = new Map<string, { at: number; value: string }>();
async function readSecret(name: string): Promise<string> {
  const hit = cache.get(name);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.value;
  const res = await sm(smUrl(name, "/versions/latest:access"));
  if (res.status === 404) throw new ProviderError("notConnected", "Not connected");
  if (res.status >= 300) secretSetupError(name, res.status, "read");
  const value = Buffer.from(String((res.data.payload as { data: string }).data), "base64").toString("utf8");
  cache.set(name, { at: Date.now(), value });
  return value;
}

// ── Credentials parse (input kadhich parat pathvat nahi) ─────────────

function bad(msg: string): never {
  throw new ProviderError("syncFailed", msg);
}

function parseCreds(provider: Provider, raw: Record<string, unknown>): { secret: string; summary: Record<string, unknown> } {
  if (provider === "gcp") {
    const key = parseGcpKey(raw.keyJson);
    return { secret: JSON.stringify(key), summary: { account: key.client_email, keyProject: key.project_id ?? null } };
  }
  if (provider === "github") {
    const account = String(raw.account ?? "multisarv14").trim();
    if (!/^[A-Za-z0-9-]{1,39}$/.test(account)) bad("GitHub account name is not valid");
    if (raw.mode === "app") {
      const appId = String(raw.appId ?? "").trim();
      const installationId = String(raw.installationId ?? "").trim();
      const privateKey = String(raw.privateKey ?? "").trim();
      if (!/^\d+$/.test(appId) || !/^\d+$/.test(installationId) || !privateKey.includes("PRIVATE KEY")) bad("App ID, Installation ID and the .pem private key are required");
      return { secret: JSON.stringify({ mode: "app", account, appId, installationId, privateKey }), summary: { account, mode: "app", appId } };
    }
    const token = String(raw.token ?? "").trim();
    if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(token)) bad("Paste a GitHub token (github_pat_… or ghp_…)");
    return { secret: JSON.stringify({ mode: "token", account, token }), summary: { account, mode: "token", last4: token.slice(-4) } };
  }
  if (provider === "asc") {
    const issuerId = String(raw.issuerId ?? "").trim();
    const keyId = String(raw.keyId ?? "").trim();
    const privateKey = String(raw.privateKey ?? "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(issuerId) || !/^[A-Z0-9]{10}$/.test(keyId) || !privateKey.includes("PRIVATE KEY")) bad("Issuer ID, Key ID and the .p8 key are required");
    return { secret: JSON.stringify({ issuerId, keyId, privateKey }), summary: { keyId } };
  }
  return { secret: "", summary: {} }; // play: GCP key vaparto
}

async function testWith(provider: Provider, secret: string) {
  if (provider === "gcp") return testGcp(parseGcpKey(secret));
  if (provider === "github") return testGithub(JSON.parse(secret) as GithubCreds);
  if (provider === "asc") return testAsc(JSON.parse(secret) as AscCreds);
  // play: GCP key + ekhada Android package (nasel tar fakt key tapasto).
  return testGcp(parseGcpKey(secret));
}

// ── Integrations ─────────────────────────────────────────────────────

type IntegrationStatus = "notConnected" | "connected" | "permissionDenied" | "error";
const asIntStatus = (s: DataStatus): IntegrationStatus => (s === "permissionDenied" ? "permissionDenied" : s === "notConnected" ? "notConnected" : "error");

async function activity(a: { type: string; actor: string; title: string; source: "system" | "provider"; projectId?: string | null; resourceId?: string | null; details?: Record<string, unknown>; key?: string; at?: Date; url?: string | null }) {
  const row = { ...a, projectId: a.projectId ?? null, resourceId: a.resourceId ?? null, details: a.details ?? {}, url: a.url ?? null, at: a.at ?? new Date(), createdAt: now() };
  if (a.key) await C.activities.doc(hashId(a.key)).set(row, { merge: true });
  else await C.activities.add(row);
}

const hashId = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 40);

export const regIntegrations = callable(async (req) => {
  await requireView(req);
  const snap = await C.integrations.get();
  const byId = new Map(snap.docs.map((d) => [d.id, d.data()]));
  const runs = await C.runs.orderBy("createdAt", "desc").limit(20).get();
  return PROVIDERS.map((p) => {
    const d = byId.get(p) ?? {};
    const run = runs.docs.find((r) => r.get("provider") === p);
    return {
      provider: p,
      status: (d.status as IntegrationStatus) ?? "notConnected",
      summary: d.summary ?? null,
      secretRef: d.secretRef ? { name: d.secretRef.name, version: d.secretRef.version } : null,
      connectedBy: d.connectedByName ?? null,
      connectedAt: d.connectedAt?.toDate?.().toISOString() ?? null,
      lastTestAt: d.lastTestAt?.toDate?.().toISOString() ?? null,
      lastSyncAt: d.lastSyncAt?.toDate?.().toISOString() ?? null,
      lastSuccessAt: d.lastSuccessAt?.toDate?.().toISOString() ?? null,
      lastError: d.lastError ?? null,
      webhook: p === "github" && d.status === "connected" ? { url: `https://asia-south1-${coreProject()}.cloudfunctions.net/regGithubWebhook`, secretSet: !!d.webhookSecretSet } : null,
      lastRun: run ? { id: run.id, status: run.get("status"), trigger: run.get("trigger"), fetched: run.get("fetched") ?? 0, changed: run.get("changed") ?? 0, errors: run.get("errors") ?? [], startedAt: run.get("startedAt")?.toDate?.().toISOString() ?? null, endedAt: run.get("endedAt")?.toDate?.().toISOString() ?? null } : null,
    };
  });
});

const providerOf = (v: unknown): Provider => (PROVIDERS.includes(v as Provider) ? (v as Provider) : fail("invalid-argument", "regBadProvider"));

/** Connect / Reconnect: tapasni ADHI, mag secret save, mag "Connected" ani pahila sync. */
export const regConnect = callable<{ provider?: string; credentials?: Record<string, unknown> }>(async (req) => {
  const by = await requireSuper(req);
  const provider = providerOf(req.data.provider);
  const ref = C.integrations.doc(provider);
  try {
    let secret: string;
    let summary: Record<string, unknown>;
    if (provider === "play") {
      // Play = GCP chi tech key; GCP connected asava.
      secret = await readSecret(SECRET.gcp);
      summary = { account: parseGcpKey(secret).client_email };
    } else ({ secret, summary } = parseCreds(provider, req.data.credentials ?? {}));
    const test = await testWith(provider, secret);
    const version = provider === "play" ? null : await putSecret(SECRET[provider], secret);
    cache.delete(SECRET[provider]);
    const prev = (await ref.get()).exists;
    await ref.set(
      {
        status: "connected",
        summary: { ...summary, ...test },
        secretRef: { name: SECRET[provider], version: version ?? "shared" },
        connectedBy: by.uid,
        connectedByName: by.me.name,
        connectedAt: now(),
        lastTestAt: now(),
        lastError: null,
        updatedAt: now(),
      },
      { merge: true },
    );
    await audit(by, prev ? "regReconnect" : "regConnect", { uid: provider });
    await activity({ type: "integration", actor: by.me.name || by.me.email, title: `${provider} ${prev ? "reconnected" : "connected"}`, source: "system", details: { provider } });
    await queueRun(provider, "connect", by.uid);
    return { ok: true, summary: { ...summary, ...test } };
  } catch (err) {
    if (!(err instanceof ProviderError)) throw err;
    // Secret save zala nahi; status badalat nahi pan error dakhavto.
    await ref.set({ lastError: err.message, lastTestAt: now(), updatedAt: now() }, { merge: true });
    return { ok: false, status: asIntStatus(err.status), error: err.message };
  }
});

export const regTest = callable<{ provider?: string }>(async (req) => {
  const by = await requireSuper(req);
  const provider = providerOf(req.data.provider);
  const ref = C.integrations.doc(provider);
  try {
    const result = await testWith(provider, await readSecret(SECRET[provider]));
    await ref.set({ status: "connected", lastTestAt: now(), lastError: null, updatedAt: now() }, { merge: true });
    return { ok: true, result };
  } catch (err) {
    if (!(err instanceof ProviderError)) throw err;
    await ref.set({ status: asIntStatus(err.status), lastTestAt: now(), lastError: err.message, updatedAt: now() }, { merge: true });
    await audit(by, "regTestFailed", { uid: provider });
    return { ok: false, status: asIntStatus(err.status), error: err.message };
  }
});

export const regDisconnect = callable<{ provider?: string }>(async (req) => {
  const by = await requireSuper(req);
  const provider = providerOf(req.data.provider);
  // Play GCP key share karto — GCP disconnect la key jate, Play pan band.
  if (provider !== "play") {
    await destroyOld(SECRET[provider], null).catch(() => undefined);
    cache.delete(SECRET[provider]);
    if (provider === "github") await destroyOld(SECRET.githubWebhook, null).catch(() => undefined);
  }
  const affected = provider === "gcp" ? ["gcp", "play"] : [provider];
  for (const p of affected) await C.integrations.doc(p).set({ status: "notConnected", secretRef: null, summary: null, lastError: null, webhookSecretSet: false, disconnectedAt: now(), disconnectedBy: by.uid, updatedAt: now() }, { merge: true });
  // Sapadlelya resources var status "Not Connected" (data tasach, pan Verified nahi).
  const snap = await C.resources.where("provider", "in", affected).get();
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = db.batch();
    for (const d of snap.docs.slice(i, i + 400)) batch.update(d.ref, { dataStatus: "notConnected", statusDetail: "Integration disconnected" });
    await batch.commit();
  }
  await audit(by, "regDisconnect", { uid: provider });
  await activity({ type: "integration", actor: by.me.name || by.me.email, title: `${provider} disconnected`, source: "system", details: { provider } });
  return { ok: true };
});

/** GitHub webhook secret banavto (ekdach dakhavto — GitHub madhe takayla). */
export const regGithubWebhookSecret = callable(async (req) => {
  const by = await requireSuper(req);
  const integ = await C.integrations.doc("github").get();
  if (integ.get("status") !== "connected") fail("failed-precondition", "regNotConnected");
  const secret = randomBytes(24).toString("hex");
  await putSecret(SECRET.githubWebhook, secret);
  cache.delete(SECRET.githubWebhook);
  await integ.ref.set({ webhookSecretSet: true, updatedAt: now() }, { merge: true });
  await audit(by, "regWebhookSecret", { uid: "github" });
  return { secret, url: `https://asia-south1-${coreProject()}.cloudfunctions.net/regGithubWebhook` };
});

// ── Sync engine ──────────────────────────────────────────────────────

/** Sync kadhich HTTP request madhe nahi: run doc banto, trigger tyala background madhe chalavto. */
async function queueRun(provider: Provider, trigger: "connect" | "manual" | "schedule", by: string | null) {
  const busy = await C.runs.where("provider", "==", provider).where("status", "in", ["queued", "running"]).limit(1).get();
  // 30 min peksha juna "running" = adaklela; navin chalu dya.
  const stale = busy.docs[0] && Date.now() - (busy.docs[0].get("createdAt")?.toMillis?.() ?? 0) > 30 * 60_000;
  if (!busy.empty && !stale) return busy.docs[0].id;
  if (stale) await busy.docs[0].ref.update({ status: "failed", errors: ["Timed out"], endedAt: now() });
  const ref = await C.runs.add({ provider, trigger, by, status: "queued", attempt: 1, createdAt: now() });
  return ref.id;
}

export const regSyncNow = callable<{ provider?: string }>(async (req) => {
  const by = await requireSuper(req);
  const provider = providerOf(req.data.provider);
  if ((await C.integrations.doc(provider).get()).get("status") !== "connected") fail("failed-precondition", "regNotConnected");
  return { runId: await queueRun(provider, "manual", by.uid) };
});

/** Dar 6 taasala: connected integrations sathi run. */
export const regScheduledSync = onSchedule({ schedule: "every 6 hours", timeZone: "Asia/Kolkata", region: "asia-south1" }, async () => {
  const snap = await C.integrations.where("status", "==", "connected").get();
  for (const d of snap.docs) await queueRun(d.id as Provider, "schedule", null);
});

const resId = (provider: string, type: ResourceType, externalId: string) => `${provider}_${type}_${hashId(externalId).slice(0, 24)}`;
const fingerprint = (f: Found) => hashId(JSON.stringify([f.name, f.parent ?? null, f.metadata, f.status ?? "verified", f.statusDetail ?? ""]));

export const onRegSyncRun = onDocumentCreated(
  { document: "reg_syncRuns/{id}", region: "asia-south1", timeoutSeconds: 540, memory: "512MiB" },
  async (event) => {
    const ref = event.data!.ref;
    const run = event.data!.data() as { provider: Provider; status: string; attempt?: number; trigger: string };
    if (run.status !== "queued") return;
    await ref.update({ status: "running", startedAt: now() });
    const provider = run.provider;
    const integ = C.integrations.doc(provider);
    try {
      const result = await fetchProvider(provider);
      const { fetched, changed } = await store(provider, result, ref.id);
      if (provider === "gcp" || provider === "github") await autoMap();
      if (provider === "gcp") await refreshDomains();
      const status = result.warnings.length ? "partial" : "done";
      await ref.update({ status, fetched, changed, errors: result.warnings.slice(0, 50), endedAt: now() });
      await integ.set({ status: "connected", lastSyncAt: now(), lastSuccessAt: now(), lastError: result.warnings.length ? `${result.warnings.length} parts could not be read (see last run)` : null, updatedAt: now() }, { merge: true });
      await activity({ type: "sync", actor: "system", source: "system", title: `${provider} sync ${status}: ${fetched} fetched, ${changed} changed`, details: { runId: ref.id, warnings: result.warnings.slice(0, 5) } });
    } catch (err) {
      const e = err instanceof ProviderError ? err : new ProviderError("syncFailed", String((err as Error)?.message ?? err));
      logger.warn("registry sync failed", { provider, message: e.message });
      await ref.update({ status: "failed", errors: [e.message], endedAt: now() });
      await integ.set({ status: e.status === "permissionDenied" ? "permissionDenied" : e.status === "notConnected" ? "notConnected" : "error", lastSyncAt: now(), lastError: e.message, updatedAt: now() }, { merge: true });
      await activity({ type: "error", actor: "system", source: "system", title: `${provider} sync failed: ${e.message}`.slice(0, 300), details: { runId: ref.id } });
      // Tatpurti chuk: ek retry (5 min nantar schedule sarkhe — navin run doc).
      if (e.status === "syncFailed" && (run.attempt ?? 1) < 3) {
        await new Promise((r) => setTimeout(r, 20_000));
        await C.runs.add({ provider, trigger: run.trigger, by: null, status: "queued", attempt: (run.attempt ?? 1) + 1, retryOf: ref.id, createdAt: now() });
      }
    }
  },
);

async function fetchProvider(provider: Provider): Promise<SyncResult> {
  if (provider === "gcp") return syncGcp(parseGcpKey(await readSecret(SECRET.gcp)));
  if (provider === "github") return syncGithub(JSON.parse(await readSecret(SECRET.github)) as GithubCreds);
  if (provider === "asc") return syncAsc(JSON.parse(await readSecret(SECRET.asc)) as AscCreds);
  // play: Firebase madhle Android package names (Play API sagle apps list karat nahi).
  const apps = await C.resources.where("type", "==", "firebaseApp").where("metadata.platform", "==", "android").get();
  const pk = new Map<string, string>();
  for (const a of apps.docs) if (!a.get("removed") && a.get("metadata.packageName")) pk.set(a.get("metadata.packageName"), a.get("name"));
  return syncPlay(parseGcpKey(await readSecret(SECRET.gcp)), [...pk].map(([packageName, name]) => ({ packageName, name })));
}

/** Idempotent upsert: ekach id, fingerprint badalla tarach "changed". Na disleli = removed. */
async function store(provider: Provider, result: SyncResult, runId: string) {
  const existing = await C.resources.where("provider", "==", provider).get();
  const old = new Map(existing.docs.map((d) => [d.id, d]));
  const seen = new Set<string>();
  let changed = 0;
  const writes: [FirebaseFirestore.DocumentReference, Record<string, unknown>][] = [];
  for (const f of result.resources) {
    const id = resId(provider, f.type, f.externalId);
    if (seen.has(id)) continue;
    seen.add(id);
    const fp = fingerprint(f);
    const prev = old.get(id);
    const status = f.status ?? "verified";
    const row: Record<string, unknown> = {
      provider,
      type: f.type,
      externalId: f.externalId,
      name: f.name,
      parent: f.parent ?? null,
      metadata: f.metadata,
      dataStatus: status,
      statusDetail: f.statusDetail ?? null,
      lastFetchedAt: now(),
      lastError: status === "verified" || status === "notPublished" ? null : (f.statusDetail ?? null),
      fingerprint: fp,
      removed: false,
      lastRunId: runId,
    };
    if (status === "verified" || status === "notPublished") row.lastSuccessAt = now();
    if (!prev) row.firstSeenAt = now();
    if (!prev || prev.get("fingerprint") !== fp || prev.get("removed")) changed++;
    writes.push([C.resources.doc(id), row]);
  }
  for (const [id, d] of old) if (!seen.has(id) && !d.get("removed")) {
    changed++;
    writes.push([d.ref, { removed: true, dataStatus: "notAvailable", statusDetail: "No longer returned by the provider", lastFetchedAt: now() }]);
  }
  writes.push(...activityWrites(provider, result.activities));
  for (let i = 0; i < writes.length; i += 400) {
    const batch = db.batch();
    for (const [ref, data] of writes.slice(i, i + 400)) batch.set(ref, data, { merge: true });
    await batch.commit();
  }
  return { fetched: result.resources.length, changed };
}

/** Provider activities (commit / run / deploy) — deterministic id, punha aale tari ekach. */
function activityWrites(provider: Provider, acts: FoundActivity[]): [FirebaseFirestore.DocumentReference, Record<string, unknown>][] {
  const writes: [FirebaseFirestore.DocumentReference, Record<string, unknown>][] = [];
  for (const a of acts) {
    const resourceId = resId(provider, a.resource.type, a.resource.externalId);
    const key = hashId(`${provider}:${a.key}`);
    writes.push([C.activities.doc(key), { type: a.type, actor: a.actor, at: new Date(a.at), title: a.title, url: a.url ?? null, details: a.details ?? {}, source: "provider", provider, resourceId, projectId: null, createdAt: now() }]);
    if (a.type === "deploy") writes.push([C.deployments.doc(key), { resourceId, version: a.details?.version ?? null, status: a.details?.status ?? null, type: a.details?.type ?? null, actor: a.actor, at: new Date(a.at), url: a.url ?? null, commit: (a.details?.sha as string) ?? null }]);
  }
  return writes;
}

/** Hosting custom domains + Core projects che website → RDAP expiry (apex domain var). */
async function refreshDomains() {
  const snap = await C.resources.where("type", "==", "domain").where("removed", "==", false).get();
  const apexes = new Set(snap.docs.map((d) => apexOf(d.get("externalId"))));
  const projects = await db.collection("projects").get();
  for (const p of projects.docs) {
    const site = String(p.get("website") ?? p.get("url") ?? "");
    try {
      if (site) apexes.add(apexOf(new URL(site.startsWith("http") ? site : `https://${site}`).hostname));
    } catch {
      /* chukicha URL */
    }
  }
  apexes.add("multisarv.com");
  for (const apex of apexes) {
    const r = await rdapExpiry(apex);
    await C.resources.doc(resId("rdap", "domain", apex)).set(
      {
        provider: "rdap",
        type: "domain",
        externalId: apex,
        name: apex,
        parent: null,
        metadata: { apex: true, expiry: r.expiry, registrar: r.registrar },
        dataStatus: r.status,
        statusDetail: r.detail ?? null,
        lastFetchedAt: now(),
        ...(r.status === "verified" ? { lastSuccessAt: now() } : {}),
        removed: false,
      },
      { merge: true },
    );
  }
}

// ── Mapping ──────────────────────────────────────────────────────────

/** "realty-sarv" = "realty_sarv" = "RealtySarv". */
export const norm = (s: string) => s.toLowerCase().replace(/[-_\s.]/g, "");

interface CoreProject {
  id: string;
  name: string;
  firebaseProjectId: string | null;
}

/**
 * DEV-000196: Core's own projects that may not have a `projects/{id}` doc (Core itself, Maha Passport,
 * TheAutoMesh). Always part of the registry so their resources auto-map instead of waiting in Pending.
 */
const BUILT_IN_REGISTRY: CoreProject[] = [
  { id: "multisarv", name: "MultiSarv Core", firebaseProjectId: "multisarv-core" },
  { id: "mahapassport", name: "Maha Passport", firebaseProjectId: "mahapassport" },
  { id: "theautomesh", name: "TheAutoMesh", firebaseProjectId: "automesh" },
];

/** Other names a project is known by (typos, old names). Compared with `norm`. */
export const ALIASES: Record<string, string[]> = {
  "pause-ask": ["pasuse-ask", "pauseask", "waitask"],
  societysarv: ["society-sarv"],
  multisarv: ["multisarv-core"],
  mahapassport: ["maha-passport", "MahaProject-Passport"],
  theautomesh: ["the-auto-mesh", "automesh"],
};

/**
 * Resources that belong to a Core project other than the one their Firebase project maps to
 * (Core's live site sits inside NOAI's Firebase project). Exact name / domain match only,
 * so NOAI's own resources are not touched.
 */
export const OWNER_OVERRIDES: Record<string, string> = {
  "core.multisarv.com": "multisarv",
  "multisarv-admin": "multisarv",
  "multisarv admin": "multisarv",
};

async function coreProjects(): Promise<CoreProject[]> {
  const snap = await db.collection("projects").get();
  const out: CoreProject[] = snap.docs.map((d) => ({ id: d.id, name: String(d.get("name") ?? d.id), firebaseProjectId: (d.get("firebase.projectId") as string | undefined) ?? null }));
  for (const b of BUILT_IN_REGISTRY) if (!out.some((p) => p.id === b.id)) out.push({ ...b });
  return out;
}

/**
 * Niyam (kramane):
 *  1. GCP project ID = Core project cha Firebase project ID / slug → auto. Repo naav = mapped GCP
 *     project ID kinva Core slug / Firebase ID → auto. GCP project che apps / sites / DB → tyach project la.
 *  2. Package / bundle / domain madhe slug kinva naav → suggest.
 *  3. Baki → pending. Admin che mapping (ani ignore) auto kadhich badlat nahi.
 */
export function decide(
  r: { id: string; type: string; name: string; parent: string | null; metadata: Record<string, unknown> },
  projects: CoreProject[],
  gcpOwner: Map<string, string>,
): { status: "mapped" | "suggested" | "pending"; projectId: string | null; reason: string } {
  const byKey = new Map<string, string>();
  for (const p of projects) {
    byKey.set(norm(p.id), p.id);
    if (p.firebaseProjectId) byKey.set(norm(p.firebaseProjectId), p.id);
  }
  if (r.type === "gcpProject") {
    const pid = String(r.metadata.projectId ?? "");
    const hit = projects.find((p) => p.firebaseProjectId === pid) ?? (byKey.get(norm(pid)) ? projects.find((p) => p.id === byKey.get(norm(pid))) : undefined);
    if (hit) return { status: "mapped", projectId: hit.id, reason: `Firebase project ${pid} is connected to ${hit.name}` };
  }
  const host = String(r.metadata.defaultUrl ?? "").toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const override = OWNER_OVERRIDES[r.name.toLowerCase()] ?? OWNER_OVERRIDES[host];
  if (override && projects.some((p) => p.id === override)) return { status: "mapped", projectId: override, reason: `${r.name} belongs to ${override}, although it sits in another Firebase project` };
  const n0 = norm(r.name);
  const gcpId = r.type === "gcpProject" ? norm(String(r.metadata.projectId ?? "")) : "";
  for (const [pid, names] of Object.entries(ALIASES)) {
    if (!projects.some((p) => p.id === pid)) continue;
    if (names.some((a) => norm(a) === n0 || (gcpId && norm(a) === gcpId))) return { status: "mapped", projectId: pid, reason: `Name is a known alias of ${pid}` };
  }
  if (r.parent && gcpOwner.has(r.parent)) return { status: "mapped", projectId: gcpOwner.get(r.parent)!, reason: `Belongs to Firebase project ${r.parent}` };
  if (r.type === "repo") {
    const n = norm(r.name);
    for (const [gcpId, owner] of gcpOwner) if (norm(gcpId) === n) return { status: "mapped", projectId: owner, reason: `Repo name matches Firebase project ${gcpId}` };
    if (byKey.has(n)) return { status: "mapped", projectId: byKey.get(n)!, reason: `Repo name matches project ${byKey.get(n)}` };
  }
  // Suggest: identifiers madhe slug / naav.
  const ids = [r.metadata.packageName, r.metadata.bundleId, r.metadata.defaultUrl, r.type === "domain" ? r.name : null, r.type === "repo" ? r.name : null, r.type === "gcpProject" ? r.metadata.projectId : null]
    .filter(Boolean)
    .map((x) => norm(String(x)));
  for (const p of projects) {
    const keys = [norm(p.id), norm(p.name), p.firebaseProjectId ? norm(p.firebaseProjectId) : ""].filter((k) => k.length >= 4);
    if (ids.some((i) => keys.some((k) => i.includes(k)))) return { status: "suggested", projectId: p.id, reason: `Identifier contains "${p.id}"` };
  }
  return { status: "pending", projectId: null, reason: "No matching name" };
}

async function autoMap() {
  const [projects, resSnap, mapSnap] = await Promise.all([coreProjects(), C.resources.where("removed", "==", false).get(), C.mappings.get()]);
  const maps = new Map(mapSnap.docs.map((d) => [d.id, d.data()]));
  const resources = resSnap.docs.filter((d) => d.get("provider") !== "rdap").map((d) => ({ id: d.id, type: d.get("type"), name: d.get("name"), parent: d.get("parent") ?? null, metadata: d.get("metadata") ?? {} }));
  // Pahile GCP projects (tyanchya mule apps / repos tharatat).
  resources.sort((a, b) => (a.type === "gcpProject" ? -1 : 0) - (b.type === "gcpProject" ? -1 : 0));
  const gcpOwner = new Map<string, string>();
  for (const r of resources.filter((x) => x.type === "gcpProject")) {
    const m = maps.get(r.id);
    const owner = m?.status === "mapped" ? (m.coreProjectId as string) : m?.mappedBy === "admin" ? null : decide(r, projects, gcpOwner).status === "mapped" ? decide(r, projects, gcpOwner).projectId : null;
    if (owner) gcpOwner.set(String(r.metadata.projectId), owner);
  }
  const batch: [string, Record<string, unknown>][] = [];
  for (const r of resources) {
    const m = maps.get(r.id);
    if (m?.mappedBy === "admin") continue; // admin cha nirnay (link / ignore) tasach
    const d = decide(r, projects, gcpOwner);
    if (m && m.status === d.status && m.coreProjectId === (d.status === "mapped" ? d.projectId : null) && m.suggestedProjectId === (d.status === "suggested" ? d.projectId : null)) continue;
    batch.push([
      r.id,
      {
        resourceId: r.id,
        coreProjectId: d.status === "mapped" ? d.projectId : null,
        suggestedProjectId: d.status === "suggested" ? d.projectId : null,
        status: d.status,
        reason: d.reason,
        mappedBy: "auto",
        confirmedAt: d.status === "mapped" ? now() : null,
        updatedAt: now(),
      },
    ]);
  }
  for (let i = 0; i < batch.length; i += 400) {
    const b = db.batch();
    for (const [id, data] of batch.slice(i, i + 400)) b.set(C.mappings.doc(id), data, { merge: true });
    await b.commit();
  }
}

export const regMap = callable<{ resourceId?: string; action?: string; projectId?: string }>(async (req) => {
  const by = await requireSuper(req);
  const resourceId = typeof req.data.resourceId === "string" && /^[\w-]{1,120}$/.test(req.data.resourceId) ? req.data.resourceId : fail("invalid-argument", "regBadResource");
  const action = ["link", "accept", "ignore", "unlink"].includes(String(req.data.action)) ? String(req.data.action) : fail("invalid-argument", "regBadAction");
  const res = await C.resources.doc(resourceId).get();
  if (!res.exists) fail("not-found", "regBadResource");
  const ref = C.mappings.doc(resourceId);
  const cur = (await ref.get()).data() ?? {};
  let projectId: string | null = null;
  if (action === "link") {
    projectId = String(req.data.projectId ?? "");
    if (!(await db.collection("projects").doc(projectId || "_").get()).exists) fail("invalid-argument", "regBadProject");
  }
  if (action === "accept") {
    projectId = (cur.suggestedProjectId as string) ?? fail("failed-precondition", "regNoSuggestion");
  }
  const row =
    action === "ignore"
      ? { status: "ignored", coreProjectId: null }
      : action === "unlink"
        ? { status: "pending", coreProjectId: null, suggestedProjectId: null }
        : { status: "mapped", coreProjectId: projectId };
  // Unlink = auto la parat (pudhchya sync la punha tharel); baki admin.
  await ref.set({ resourceId, ...row, mappedBy: action === "unlink" ? "auto" : "admin", reason: `${action} by ${by.me.name || by.me.email}`, confirmedAt: action === "link" || action === "accept" ? now() : null, updatedAt: now(), updatedBy: by.uid }, { merge: true });
  await audit(by, "regMapping", { uid: resourceId }, { mappingAction: action, projectId });
  await activity({
    type: "mapping",
    actor: by.me.name || by.me.email,
    source: "system",
    title: `${res.get("name")} ${action === "ignore" ? "ignored" : action === "unlink" ? "unlinked" : `linked to ${projectId}`}`,
    projectId: projectId ?? (cur.coreProjectId as string | null) ?? null,
    resourceId,
    details: { action, from: cur.coreProjectId ?? null, to: projectId },
  });
  return { ok: true };
});

// ── Read models ──────────────────────────────────────────────────────

const iso = (v: unknown) => (v && typeof v === "object" && "toDate" in v ? (v as { toDate(): Date }).toDate().toISOString() : null);

async function loadAll() {
  const [projects, res, maps, integ] = await Promise.all([coreProjects(), C.resources.get(), C.mappings.get(), C.integrations.get()]);
  const mapping = new Map(maps.docs.map((d) => [d.id, d.data()]));
  const integrations = Object.fromEntries(integ.docs.map((d) => [d.id, d.get("status") ?? "notConnected"])) as Record<string, string>;
  const resources = res.docs
    .filter((d) => !d.get("removed"))
    .map((d) => {
      const m = mapping.get(d.id);
      const provider = d.get("provider") as string;
      const connected = provider === "rdap" || integrations[provider] === "connected";
      return {
        id: d.id,
        provider,
        type: d.get("type") as ResourceType,
        externalId: d.get("externalId") as string,
        name: d.get("name") as string,
        parent: (d.get("parent") as string | null) ?? null,
        metadata: (d.get("metadata") ?? {}) as Record<string, unknown>,
        // Integration tutla tar juna data "Verified" dakhavat nahi.
        dataStatus: (connected ? d.get("dataStatus") : "notConnected") as DataStatus,
        statusDetail: (d.get("statusDetail") as string | null) ?? null,
        lastFetchedAt: iso(d.get("lastFetchedAt")),
        lastSuccessAt: iso(d.get("lastSuccessAt")),
        mapping: m ? { status: m.status as string, projectId: (m.coreProjectId as string | null) ?? null, suggested: (m.suggestedProjectId as string | null) ?? null, mappedBy: m.mappedBy as string, reason: (m.reason as string) ?? "" } : { status: "pending", projectId: null, suggested: null, mappedBy: "auto", reason: "" },
      };
    });
  return { projects, resources, integrations };
}
type Res = Awaited<ReturnType<typeof loadAll>>["resources"][number];

/** Naming mismatch: repo naav ≠ Firebase ID, repo ahe pan Firebase nahi, kinva ulat. */
export function mismatches(projectId: string, resources: Pick<Res, "type" | "name" | "metadata" | "mapping">[]) {
  const mine = resources.filter((r) => r.mapping.status === "mapped" && r.mapping.projectId === projectId);
  const repos = mine.filter((r) => r.type === "repo").map((r) => r.name);
  const gcp = mine.filter((r) => r.type === "gcpProject").map((r) => String(r.metadata.projectId));
  const out: string[] = [];
  if (repos.length && !gcp.length) out.push(`Has GitHub repo ${repos.map((r) => `'${r}'`).join(", ")} but no Firebase / GCP project`);
  if (gcp.length && !repos.length) out.push(`Has Firebase project ${gcp.map((g) => `'${g}'`).join(", ")} but no GitHub repo`);
  if (repos.length && gcp.length && !repos.some((r) => gcp.some((g) => norm(g) === norm(r)))) out.push(`Repo ${repos.map((r) => `'${r}'`).join(", ")} vs Firebase ${gcp.map((g) => `'${g}'`).join(", ")} — names differ`);
  return out;
}

function summarize(p: CoreProject, resources: Res[]) {
  const mine = resources.filter((r) => r.mapping.status === "mapped" && r.mapping.projectId === p.id);
  const of = (t: ResourceType) => mine.filter((r) => r.type === t);
  const apps = of("firebaseApp");
  const latest = <T>(xs: T[], key: (x: T) => string | null) => xs.filter((x) => key(x)).sort((a, b) => String(key(b)).localeCompare(String(key(a))))[0];
  const repo = latest(of("repo"), (r) => ((r.metadata.lastCommit as { date?: string } | null)?.date ?? null));
  const site = latest(of("hostingSite"), (r) => ((r.metadata.lastRelease as { time?: string } | null)?.time ?? null));
  const play = of("playApp");
  const ios = of("iosApp");
  const dbs = of("database");
  const worst = (xs: Res[]): DataStatus | null => {
    if (!xs.length) return null;
    const order: DataStatus[] = ["syncFailed", "permissionDenied", "notConnected", "notAvailable", "notPublished", "verified"];
    return order.find((s) => xs.some((x) => x.dataStatus === s)) ?? "verified";
  };
  return {
    id: p.id,
    name: p.name,
    firebaseProjectId: p.firebaseProjectId,
    // Hosting sites count as Web too (DEV-000196).
    platforms: { web: apps.some((a) => a.metadata.platform === "web") || of("hostingSite").length > 0, android: apps.some((a) => a.metadata.platform === "android"), ios: apps.some((a) => a.metadata.platform === "ios") },
    appsStatus: worst(apps),
    play: play.length ? { status: worst(play), live: play.some((x) => x.metadata.live), version: (play.find((x) => x.metadata.live)?.metadata.liveVersion as string | null) ?? null } : null,
    appStore: ios.length ? { status: worst(ios), stage: (ios[0].metadata.stage as string) ?? null } : null,
    lastCommit: repo ? { ...(repo.metadata.lastCommit as object), repo: repo.name, status: repo.dataStatus } : null,
    lastDeploy: site ? { ...(site.metadata.lastRelease as object), site: site.name, status: site.dataStatus } : null,
    databases: dbs.map((d) => ({ kind: d.metadata.kind as string, name: d.name, status: d.dataStatus })),
    counts: { repos: of("repo").length, cloud: of("gcpProject").length, apps: apps.length, sites: of("hostingSite").length },
    syncStatus: worst(mine),
    lastSync: mine.map((r) => r.lastFetchedAt).filter(Boolean).sort().pop() ?? null,
    warnings: mismatches(p.id, resources),
  };
}

export const regProjects = callable(async (req) => {
  await requireView(req);
  const { projects, resources, integrations } = await loadAll();
  return { integrations, projects: projects.map((p) => summarize(p, resources)) };
});

export const regProject = callable<{ id?: string }>(async (req) => {
  await requireView(req);
  const { projects, resources, integrations } = await loadAll();
  const p = projects.find((x) => x.id === req.data.id);
  if (!p) fail("not-found", "regBadProject");
  const doc = (await db.collection("projects").doc(p!.id).get()).data() ?? {};
  const mine = resources.filter((r) => r.mapping.status === "mapped" && r.mapping.projectId === p!.id);
  const resIds = new Set(mine.map((r) => r.id));
  const acts = await C.activities.where("resourceId", "in", [...resIds].slice(0, 29).concat(["_"])).orderBy("at", "desc").limit(100).get().catch(() => null);
  const byProject = await C.activities.where("projectId", "==", p!.id).orderBy("at", "desc").limit(50).get();
  const deployIds = mine.filter((r) => r.type === "hostingSite").map((r) => r.id);
  const deploys = deployIds.length ? await C.deployments.where("resourceId", "in", deployIds.slice(0, 30)).orderBy("at", "desc").limit(20).get() : null;
  // Domain expiry: project che domains → apex RDAP record.
  const apexMap = new Map(resources.filter((r) => r.provider === "rdap").map((r) => [r.name, r]));
  const domains = mine
    .filter((r) => r.type === "domain")
    .map((r) => ({ domain: r.name, apex: apexOf(r.name), rdap: apexMap.get(apexOf(r.name)) ?? null }))
    .map((d) => ({ domain: d.domain, expiry: (d.rdap?.metadata.expiry as string | null) ?? null, status: d.rdap?.dataStatus ?? "notAvailable", detail: d.rdap?.statusDetail ?? null }));
  const activityRows = [...(acts?.docs ?? []), ...byProject.docs]
    .filter((d, i, all) => all.findIndex((x) => x.id === d.id) === i)
    .map((d) => ({ id: d.id, type: d.get("type"), title: d.get("title"), actor: d.get("actor"), source: d.get("source"), at: iso(d.get("at")), url: d.get("url") ?? null }))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))
    .slice(0, 100);
  return {
    integrations,
    project: { ...summarize(p!, resources), tagline: doc.tagline ?? "", connected: !!doc.connected, type: doc.type ?? null },
    resources: mine,
    deployments: deploys?.docs.map((d) => ({ id: d.id, version: d.get("version"), status: d.get("status"), type: d.get("type"), actor: d.get("actor"), at: iso(d.get("at")), url: d.get("url"), resourceId: d.get("resourceId") })) ?? [],
    domains,
    activities: activityRows,
  };
});

/** Pending Mappings / filtered lists — resource type, mapping status. */
export const regResources = callable(async (req) => {
  await requireView(req);
  const { projects, resources, integrations } = await loadAll();
  return {
    integrations,
    projects: projects.map((p) => ({ id: p.id, name: p.name })),
    resources,
    mismatches: projects.map((p) => ({ projectId: p.id, name: p.name, issues: mismatches(p.id, resources) })).filter((m) => m.issues.length),
  };
});

export const regOverview = callable(async (req) => {
  await requireView(req);
  const { projects, resources, integrations } = await loadAll();
  const intSnap = await C.integrations.get();
  const runs = await C.runs.orderBy("createdAt", "desc").limit(50).get();
  const cutoff = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const soon = new Date(Date.now() + 30 * 86_400_000).toISOString();
  const apps = resources.filter((r) => r.type === "firebaseApp");
  const failedRuns = runs.docs.filter((r) => r.get("status") === "failed" && Date.now() - (r.get("createdAt")?.toMillis?.() ?? 0) < 7 * 86_400_000);
  const chatGroups = await chatGroupChecks(projects.map((p) => p.id));
  return {
    // DEV-000245: per-project setup checklist (first tab). The group's name is not sent: done / not done only.
    checklist: projects.map((p) => ({ id: p.id, name: p.name, chatGroup: chatGroups.get(p.id) ?? null })).sort((a, b) => a.name.localeCompare(b.name)),
    counts: {
      coreProjects: projects.length,
      cloudProjects: resources.filter((r) => r.type === "gcpProject").length,
      repos: resources.filter((r) => r.type === "repo").length,
      webApps: apps.filter((a) => a.metadata.platform === "web").length,
      androidApps: apps.filter((a) => a.metadata.platform === "android").length,
      iosApps: apps.filter((a) => a.metadata.platform === "ios").length,
      liveStoreApps: resources.filter((r) => (r.type === "playApp" && r.metadata.live) || (r.type === "iosApp" && r.metadata.stage === "Live")).length,
      pendingMappings: resources.filter((r) => r.provider !== "rdap" && (r.mapping.status === "pending" || r.mapping.status === "suggested")).length,
      namingMismatches: projects.filter((p) => mismatches(p.id, resources).length).length,
      inactiveRepos: resources.filter((r) => r.type === "repo" && String((r.metadata.lastCommit as { date?: string } | null)?.date ?? r.metadata.pushedAt ?? "") < cutoff).length,
      failedSyncs: failedRuns.length,
      // Same rule as the Integrations page: a failed status OR a last run that could not read some parts (lastError set).
      integrationErrors: PROVIDERS.filter((p) => {
        const s = integrations[p];
        return s === "error" || s === "permissionDenied" || !!intSnap.docs.find((x) => x.id === p)?.get("lastError");
      }).length,
      expiringDomains: resources.filter((r) => r.provider === "rdap" && r.metadata.expiry && String(r.metadata.expiry) < soon).length,
    },
    integrations: PROVIDERS.map((p) => {
      const d = intSnap.docs.find((x) => x.id === p);
      return { provider: p, status: (d?.get("status") as string) ?? "notConnected", lastSuccessAt: iso(d?.get("lastSuccessAt")), lastError: (d?.get("lastError") as string | null) ?? null };
    }),
    lastSync: runs.docs.find((r) => r.get("status") === "done" || r.get("status") === "partial")?.get("endedAt")?.toDate?.().toISOString() ?? null,
  };
});

export const regHistory = callable<{ projectId?: string; type?: string; provider?: string; source?: string; actor?: string; from?: string; to?: string; before?: string }>(async (req) => {
  await requireView(req);
  let q: FirebaseFirestore.Query = C.activities.orderBy("at", "desc");
  if (req.data.from) q = q.where("at", ">=", new Date(`${req.data.from}T00:00:00+05:30`));
  if (req.data.to) q = q.where("at", "<=", new Date(`${req.data.to}T23:59:59+05:30`));
  if (req.data.before) q = q.where("at", "<", new Date(req.data.before));
  // Itar filters memory madhe (index cha gonḍhal nako): 500 paryant vachun.
  const snap = await q.limit(500).get();
  const maps = await C.mappings.where("status", "==", "mapped").get();
  const owner = new Map(maps.docs.map((d) => [d.id, d.get("coreProjectId") as string]));
  const rows = snap.docs
    .map((d) => ({
      id: d.id,
      type: d.get("type") as string,
      title: d.get("title") as string,
      actor: d.get("actor") as string,
      source: d.get("source") as string,
      provider: (d.get("provider") as string) ?? (d.get("details.provider") as string) ?? null,
      at: iso(d.get("at")),
      url: (d.get("url") as string | null) ?? null,
      projectId: (d.get("projectId") as string | null) ?? owner.get(d.get("resourceId")) ?? null,
    }))
    .filter(
      (r) =>
        (!req.data.projectId || r.projectId === req.data.projectId) &&
        (!req.data.type || r.type === req.data.type) &&
        (!req.data.provider || r.provider === req.data.provider) &&
        (!req.data.source || r.source === req.data.source) &&
        (!req.data.actor || String(r.actor).toLowerCase().includes(req.data.actor.toLowerCase())),
    );
  return { rows: rows.slice(0, 200), more: snap.size === 500, last: snap.docs[snap.size - 1] ? iso(snap.docs[snap.size - 1].get("at")) : null };
});

// ── Setup checklist (DEV-000244) ─────────────────────────────────────

/** Core projects of the checklist: the registry list plus NOAI (built into the panel, it may have no `projects` doc). */
async function checklistProjects(): Promise<CoreProject[]> {
  const projects = await coreProjects();
  const noai = projects.find((p) => p.id === "noai");
  if (!noai) projects.push({ id: "noai", name: "NOAI", firebaseProjectId: "noai-17bdc" });
  else noai.firebaseProjectId ??= "noai-17bdc";
  return projects;
}

/** A group named like the project (case and extra spaces ignored): a hint to link it, never a link by itself. */
const groupName = (v: unknown) => String(v ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/** Same rule as `setProjectChatGroup`: only a group the caller is in can be linked. */
const isMember = (g: FirebaseFirestore.DocumentSnapshot, uid: string) => ((g.get("members") ?? []) as string[]).includes(uid);

export const regChecklist = callable(async (req) => {
  const { uid, me } = await requireView(req);
  const canLink = req.auth?.token.superAdmin === true && isSuperRole(me);
  const [{ resources, integrations }, all, integ, docs, groups, manual] = await Promise.all([
    loadAll(),
    checklistProjects(),
    C.integrations.get(),
    db.collection("projects").get(),
    db.collection("chats").where("type", "==", "group").select("name", "members", "names", "projectId").get(),
    C.checklist.get(),
  ]);
  const synced = (p: Provider) => integrations[p] === "connected" && !!integ.docs.find((d) => d.id === p)?.get("lastSuccessAt");
  const read = { gcp: synced("gcp"), github: synced("github"), play: synced("play"), asc: synced("asc") };
  // Member names are shown, so only projects this user has access to.
  const projects = all.filter((p) => projectAllowed(me, p.id));
  return {
    projects: projects
      .map((p) => {
        const own = manual.docs.find((d) => d.id === p.id);
        // The link counts only while the project and the group point at each other (DEV-000245).
        const chatId = (docs.docs.find((d) => d.id === p.id)?.get("chatGroupId") as string | undefined) || null;
        const found = chatId ? groups.docs.find((g) => g.id === chatId) : undefined;
        const group = found?.get("projectId") === p.id ? found : undefined;
        const taken = (g: FirebaseFirestore.DocumentSnapshot) => {
          const other = g.get("projectId") as string | undefined;
          return !!other && other !== p.id && docs.docs.find((d) => d.id === other)?.get("chatGroupId") === g.id;
        };
        const names = (group?.get("names") ?? {}) as Record<string, string>;
        const entries = (own?.get("items") ?? {}) as Record<string, ManualEntry & { at: unknown }>;
        return {
          id: p.id,
          name: p.name,
          chatId: group ? chatId : null,
          linkable: canLink ? groups.docs.filter((g) => isMember(g, uid) && !taken(g)).map((g) => ({ id: g.id, name: String(g.get("name")), members: (g.get("members") ?? []).length as number })) : [],
          items: buildChecklist({
            project: p,
            resources,
            read,
            chat: {
              linked: group ? { name: String(group.get("name")), members: ((group.get("members") ?? []) as string[]).map((m) => names[m] ?? "Unknown user") } : chatId && !found ? "gone" : null,
              sameName: (groups.docs.find((g) => groupName(g.get("name")) === groupName(p.name))?.get("name") as string | undefined) ?? null,
            },
            panel: { builtIn: isBuiltIn(p.id), connected: docs.docs.find((d) => d.id === p.id)?.get("connected") === true },
            mismatches: mismatches(p.id, resources),
            manual: Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, { ...v, at: iso(v.at) }])),
            now: new Date(),
          }),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
});

/** Hand entry for one item; `status: ""` clears it. "Done" needs a note — never done without data. */
export const regChecklistSet = callable<{ projectId?: string; key?: string; status?: string; note?: string }>(async (req) => {
  const projectId = typeof req.data.projectId === "string" && /^[\w-]{1,60}$/.test(req.data.projectId) ? req.data.projectId : fail("invalid-argument", "regBadProject");
  const by = await requireSuperForProject(req, projectId);
  if (!(await checklistProjects()).some((p) => p.id === projectId)) fail("invalid-argument", "regBadProject");
  const key = CHECKLIST_KEYS.includes(req.data.key as ChecklistKey) ? (req.data.key as ChecklistKey) : fail("invalid-argument", "regBadAction");
  const status = ["done", "missing", "na", ""].includes(String(req.data.status)) ? String(req.data.status) : fail("invalid-argument", "regBadAction");
  const note = typeof req.data.note === "string" ? req.data.note.trim().slice(0, 300) : "";
  if (key === "chat" && (status === "done" || status === "missing")) fail("invalid-argument", "regBadAction");
  if (status === "done" && !note) fail("invalid-argument", "regNoteNeeded");
  await C.checklist.doc(projectId).set({ items: { [key]: status ? { status, note, by: by.uid, byName: by.me.name || by.me.email, at: now() } : FieldValue.delete() } }, { merge: true });
  await audit(by, "regChecklist", { uid: projectId }, { item: key, status: status || "cleared" });
  return { ok: true };
});

/** Link an existing chat group to a project; `chatId: ""` removes the link. */
export const regChatLink = callable<{ projectId?: string; chatId?: string }>(async (req) => {
  const projectId = typeof req.data.projectId === "string" && /^[\w-]{1,60}$/.test(req.data.projectId) ? req.data.projectId : fail("invalid-argument", "regBadProject");
  const by = await requireSuperForProject(req, projectId);
  if (!(await checklistProjects()).some((p) => p.id === projectId)) fail("invalid-argument", "regBadProject");
  const chatId = typeof req.data.chatId === "string" && /^[\w-]{0,120}$/.test(req.data.chatId) ? req.data.chatId : fail("invalid-argument", "regBadGroup");
  const projectRef = db.collection("projects").doc(projectId);
  await db.runTransaction(async (tx) => {
    const project = await tx.get(projectRef);
    // Only a project listed in Projects can have a group, as in `setProjectChatGroup`.
    if (!isBuiltIn(projectId) && (!project.exists || project.get("builtIn") === true)) fail("invalid-argument", "regBadProject");
    const old = project.get("chatGroupId") as string | undefined;
    const next = chatId ? await tx.get(db.collection("chats").doc(chatId)) : null;
    if (next) {
      if (next.get("type") !== "group" || !isMember(next, by.uid)) fail("invalid-argument", "regBadGroup");
      const other = next.get("projectId") as string | undefined;
      if (other && other !== projectId && (await tx.get(db.collection("projects").doc(other))).get("chatGroupId") === chatId) fail("failed-precondition", "chatGroupTaken");
    }
    const prev = old && old !== chatId ? await tx.get(db.collection("chats").doc(old)) : null;
    if (!old && !chatId) return;
    if (prev && prev.get("projectId") === projectId) tx.update(prev.ref, { projectId: FieldValue.delete() });
    if (next) tx.update(next.ref, { projectId });
    writeProjectChatGroup(tx, projectId, chatId || null, by.uid);
  });
  await audit(by, "regChatLink", { uid: projectId }, { chatId: chatId || null });
  return { ok: true };
});

// ── GitHub webhook ───────────────────────────────────────────────────

/** Signature + delivery ID (create → duplicate / replay nakar). Kaam trigger madhe. */
export const regGithubWebhook = onRequest({ region: "asia-south1", invoker: "public", maxInstances: 3 }, async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).send("POST only");
    return;
  }
  const delivery = String(req.header("x-github-delivery") ?? "");
  const event = String(req.header("x-github-event") ?? "");
  const sig = String(req.header("x-hub-signature-256") ?? "");
  let secret: string;
  try {
    secret = await readSecret(SECRET.githubWebhook);
  } catch {
    res.status(503).send("Webhook secret not set");
    return;
  }
  const expected = `sha256=${createHmac("sha256", secret).update(req.rawBody).digest("hex")}`;
  if (!sig || sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    res.status(401).send("Bad signature");
    return;
  }
  if (!/^[\w-]{8,64}$/.test(delivery)) {
    res.status(400).send("No delivery id");
    return;
  }
  if (event === "ping") {
    res.status(200).send("pong");
    return;
  }
  try {
    await C.webhooks.doc(delivery).create({ provider: "github", event, receivedAt: now(), processed: false, payload: JSON.stringify(req.body).slice(0, 200_000) });
  } catch {
    res.status(200).send("duplicate");
    return;
  }
  res.status(202).send("queued");
});

export const onRegWebhook = onDocumentCreated({ document: "reg_webhooks/{id}", region: "asia-south1", timeoutSeconds: 120 }, async (e) => {
  const d = e.data!.data();
  const event = d.event as string;
  const body = JSON.parse(d.payload as string) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const repo = body.repository as { id: number; name: string; full_name: string; html_url: string; default_branch: string; pushed_at?: unknown } | undefined;
  if (repo) {
    const id = resId("github", "repo", String(repo.id));
    const update: Record<string, unknown> = { lastFetchedAt: now() };
    const acts: FoundActivity[] = [];
    if (event === "push" && body.head_commit && String(body.ref) === `refs/heads/${repo.default_branch}`) {
      const c = body.head_commit;
      update["metadata.lastCommit"] = { sha: c.id, message: String(c.message).split("\n")[0].slice(0, 200), author: c.author?.username ?? c.author?.name ?? "unknown", date: c.timestamp, url: c.url };
      update["metadata.pushedAt"] = new Date().toISOString();
      for (const cm of (body.commits ?? []).slice(-20)) {
        acts.push({ key: `commit:${repo.id}:${cm.id}`, resource: { type: "repo", externalId: String(repo.id) }, type: "commit", actor: cm.author?.username ?? cm.author?.name ?? "unknown", at: cm.timestamp, title: `${repo.name}: ${String(cm.message).split("\n")[0].slice(0, 160)}`, url: cm.url, details: { sha: cm.id } });
      }
    }
    if (event === "pull_request" && body.pull_request) {
      const pr = body.pull_request;
      acts.push({ key: `pr:${repo.id}:${pr.number}:${body.action}`, resource: { type: "repo", externalId: String(repo.id) }, type: "pullRequest", actor: body.sender?.login ?? "unknown", at: pr.updated_at, title: `${repo.name}: PR #${pr.number} ${body.action} – ${pr.title}`, url: pr.html_url });
    }
    if (event === "workflow_run" && body.workflow_run) {
      const w = body.workflow_run;
      update["metadata.lastRun"] = { name: w.name, status: w.status, conclusion: w.conclusion, at: w.updated_at, url: w.html_url };
      acts.push({ key: `run:${w.id}:${w.status}:${w.conclusion ?? ""}`, resource: { type: "repo", externalId: String(repo.id) }, type: "actionsRun", actor: w.actor?.login ?? "github-actions", at: w.updated_at, title: `${repo.name}: ${w.name} ${w.conclusion ?? w.status}`, url: w.html_url });
    }
    if (event === "deployment" && body.deployment) {
      const dep = body.deployment;
      acts.push({ key: `ghdeploy:${dep.id}`, resource: { type: "repo", externalId: String(repo.id) }, type: "deploy", actor: dep.creator?.login ?? "unknown", at: dep.created_at, title: `${repo.name}: deployment to ${dep.environment}`, url: repo.html_url, details: { sha: dep.sha } });
    }
    if ((await C.resources.doc(id).get()).exists) await C.resources.doc(id).update(update);
    const batch = db.batch();
    for (const [ref, data] of activityWrites("github", acts)) batch.set(ref, data, { merge: true });
    await batch.commit();
  }
  await e.data!.ref.update({ processed: true, processedAt: now() });
});
