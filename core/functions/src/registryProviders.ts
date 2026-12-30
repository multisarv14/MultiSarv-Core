/**
 * Project Registry — provider adapters (fakt READ calls).
 *
 *   gcp     Cloud Resource Manager, Firebase Management, Hosting, Firestore Admin, RTDB, Cloud SQL,
 *           Cloud Functions, Cloud Billing — ekach read-only service account (JSON key).
 *   github  multisarv14: fine-grained PAT (read-only) kinva GitHub App (installation token).
 *   play    Android Publisher — tech GCP service account; edits FAKT vachayla, nantar lagech delete.
 *   asc     App Store Connect API key (Issuer ID, Key ID, .p8) — optional.
 *   rdap    public RDAP (domain expiry) — key nahi.
 *
 * Pratyek adapter `Found[]` deto; chuk `ProviderError` (status: permissionDenied / notAvailable /
 * syncFailed) — kadhich andaj kinva rikama "Verified" nahi.
 */
import { createSign } from "node:crypto";

import { GoogleAuth, type JWTInput } from "google-auth-library";

// ── Status ───────────────────────────────────────────────────────────

export type DataStatus = "verified" | "notConnected" | "permissionDenied" | "syncFailed" | "notAvailable" | "notPublished";

export class ProviderError extends Error {
  constructor(
    public status: DataStatus,
    message: string,
  ) {
    super(message);
  }
}

/** Ek sapadleli vastu (resource) — id = provider + type + externalId (duplicate nahi). */
export interface Found {
  type: ResourceType;
  externalId: string;
  name: string;
  /** Parent cha externalId (app / site / database → tyacha GCP project ID). */
  parent?: string | null;
  metadata: Record<string, unknown>;
  /** Ya resource cha data status (default verified). */
  status?: DataStatus;
  statusDetail?: string;
}

export type ResourceType = "gcpProject" | "firebaseApp" | "hostingSite" | "database" | "repo" | "playApp" | "iosApp" | "domain";

export interface FoundActivity {
  /** Deterministic id (commit sha, release name) — punha sync la duplicate nahi. */
  key: string;
  resource: { type: ResourceType; externalId: string };
  type: "commit" | "pullRequest" | "actionsRun" | "deploy" | "storeRelease";
  actor: string;
  at: string;
  title: string;
  url?: string | null;
  details?: Record<string, unknown>;
}

export interface SyncResult {
  resources: Found[];
  activities: FoundActivity[];
  /** Kahi bhag milale nahit (API band / permission) — run "partial". */
  warnings: string[];
}

// ── HTTP ─────────────────────────────────────────────────────────────

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Retry: 429 / 5xx / network — 3 vela, back-off (Retry-After asel tar to). */
async function http(url: string, init: RequestInit & { retries?: number } = {}): Promise<Response> {
  const tries = init.retries ?? 3;
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
      if (res.status === 429 || res.status >= 500) {
        const wait = Number(res.headers.get("retry-after")) * 1000 || 1000 * 2 ** i;
        if (i < tries - 1) {
          await sleep(Math.min(wait, 20_000));
          continue;
        }
      }
      return res;
    } catch (err) {
      last = err;
      await sleep(1000 * 2 ** i);
    }
  }
  throw new ProviderError("syncFailed", `Network error: ${String((last as Error)?.message ?? last)}`);
}

/** Google API error → status. "API not enabled" = Not Available; 403 = Permission Denied. */
function googleError(api: string, status: number, body: { error?: { message?: string; status?: string; details?: { reason?: string }[] } }): ProviderError {
  const msg = body.error?.message ?? `HTTP ${status}`;
  const reason = body.error?.details?.map((d) => d.reason).join(",") ?? "";
  if (/SERVICE_DISABLED|has not been used|is disabled/i.test(reason + msg)) return new ProviderError("notAvailable", `${api} API is not enabled: ${msg}`);
  if (status === 401) return new ProviderError("permissionDenied", `${api}: credentials rejected (${msg})`);
  if (status === 403) return new ProviderError("permissionDenied", `${api}: permission denied (${msg})`);
  return new ProviderError("syncFailed", `${api}: ${msg}`);
}

// ── Google (service account) ─────────────────────────────────────────

export interface GcpKey extends JWTInput {
  client_email: string;
  private_key: string;
  project_id?: string;
}

export function parseGcpKey(raw: unknown): GcpKey {
  let k: GcpKey;
  try {
    k = typeof raw === "string" ? JSON.parse(raw) : (raw as GcpKey);
  } catch {
    throw new ProviderError("syncFailed", "This is not a JSON service account key file.");
  }
  if (k?.type !== "service_account" || !k.client_email || !k.private_key) throw new ProviderError("syncFailed", "This is not a service account key (type must be service_account).");
  return k;
}

export class Google {
  private auth: GoogleAuth;
  constructor(
    public key: GcpKey,
    // Billing / Functions / Firestore Admin ".read-only" scope swikarat nahit. Read-only pana IAM
    // roles mule (Viewer, Firebase Viewer, Billing Viewer) — code madhe fakt GET / list.
    scopes = ["https://www.googleapis.com/auth/cloud-platform"],
  ) {
    this.auth = new GoogleAuth({ credentials: key, scopes });
  }

  async token() {
    try {
      const t = await (await this.auth.getClient()).getAccessToken();
      if (!t.token) throw new Error("no token");
      return t.token;
    } catch (err) {
      throw new ProviderError("permissionDenied", `Google rejected the key: ${String((err as Error).message)}`);
    }
  }

  async get<T>(api: string, url: string, method = "GET", body?: unknown): Promise<T> {
    const res = await http(url, { method, headers: { Authorization: `Bearer ${await this.token()}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
    if (!res.ok) throw googleError(api, res.status, data);
    return data as T;
  }

  /** Sagle pages (`nextPageToken`). */
  async list<T>(api: string, url: string, field: string): Promise<T[]> {
    const out: T[] = [];
    let token = "";
    for (let page = 0; page < 50; page++) {
      const sep = url.includes("?") ? "&" : "?";
      const data = await this.get<Record<string, unknown>>(api, `${url}${sep}pageSize=100${token ? `&pageToken=${encodeURIComponent(token)}` : ""}`);
      out.push(...((data[field] as T[]) ?? []));
      token = (data.nextPageToken as string) ?? "";
      if (!token) break;
    }
    return out;
  }
}

/** Ek bhag milala nahi tar baki sync chalu — resource var status lavto. */
async function part<T>(warnings: string[], label: string, fn: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; err: ProviderError }> {
  try {
    return { ok: true, value: await fn() };
  } catch (err) {
    const e = err instanceof ProviderError ? err : new ProviderError("syncFailed", String((err as Error)?.message ?? err));
    warnings.push(`${label}: ${e.message}`);
    return { ok: false, err: e };
  }
}

/** Connect / Test: projects list hoto ka. */
export async function testGcp(key: GcpKey) {
  const g = new Google(key);
  const data = await g.get<{ projects?: unknown[] }>("Cloud Resource Manager", "https://cloudresourcemanager.googleapis.com/v1/projects?pageSize=5");
  return { account: key.client_email, sample: data.projects?.length ?? 0 };
}

interface GProject {
  projectId: string;
  projectNumber: string;
  name: string;
  lifecycleState: string;
}

export async function syncGcp(key: GcpKey): Promise<SyncResult> {
  const g = new Google(key);
  const warnings: string[] = [];
  const resources: Found[] = [];
  const activities: FoundActivity[] = [];

  const projects = await g.list<GProject>("Cloud Resource Manager", "https://cloudresourcemanager.googleapis.com/v1/projects", "projects");
  const fb = await part(warnings, "Firebase Management", () => g.list<{ projectId: string; displayName?: string }>("Firebase Management", "https://firebase.googleapis.com/v1beta1/projects", "results"));
  const firebaseIds = new Set(fb.ok ? fb.value.map((p) => p.projectId) : []);

  for (const p of projects.filter((x) => x.lifecycleState === "ACTIVE")) {
    const pid = p.projectId;
    const isFirebase = fb.ok ? firebaseIds.has(pid) : null;
    const billing = await part(warnings, `${pid} billing`, () => g.get<{ billingEnabled?: boolean }>("Cloud Billing", `https://cloudbilling.googleapis.com/v1/projects/${pid}/billingInfo`));
    const functions = await part(warnings, `${pid} functions`, () =>
      g.list<{ name: string; updateTime?: string; state?: string; environment?: string }>("Cloud Functions", `https://cloudfunctions.googleapis.com/v2/projects/${pid}/locations/-/functions`, "functions"),
    );
    // DEV-000244: which lists were really read, so the checklist never calls an unread thing "missing".
    const reads: Record<string, DataStatus> = {};
    resources.push({
      type: "gcpProject",
      externalId: p.projectNumber,
      name: p.name || pid,
      metadata: {
        projectId: pid,
        projectNumber: p.projectNumber,
        lifecycleState: p.lifecycleState,
        firebase: isFirebase,
        firebaseStatus: fb.ok ? "verified" : fb.err.status,
        billingEnabled: billing.ok ? !!billing.value.billingEnabled : null,
        billingStatus: billing.ok ? "verified" : billing.err.status,
        functions: functions.ok
          ? functions.value.map((f) => ({ name: f.name.split("/").pop(), region: f.name.split("/")[3], updateTime: f.updateTime ?? null, state: f.state ?? null }))
          : null,
        functionsStatus: functions.ok ? "verified" : functions.err.status,
        functionsError: functions.ok ? null : functions.err.message,
        reads,
      },
    });
    if (!isFirebase) {
      // Firebase nasel tar apps / hosting / RTDB nahit — Firestore / SQL tari tapasa.
      if (isFirebase === false) Object.assign(reads, { web: "notAvailable", android: "notAvailable", ios: "notAvailable", hosting: "notAvailable", rtdb: "notAvailable" });
      Object.assign(reads, await databases(g, pid, resources, warnings));
      continue;
    }

    // Apps — pratyek platform vegla record.
    for (const [kind, path, idField] of [
      ["web", "webApps", null],
      ["android", "androidApps", "packageName"],
      ["ios", "iosApps", "bundleId"],
    ] as const) {
      const apps = await part(warnings, `${pid} ${kind} apps`, () =>
        g.list<{ appId: string; displayName?: string; packageName?: string; bundleId?: string; state?: string }>("Firebase Management", `https://firebase.googleapis.com/v1beta1/projects/${pid}/${path}`, "apps"),
      );
      reads[kind] = apps.ok ? "verified" : apps.err.status;
      if (!apps.ok) continue;
      for (const a of apps.value) {
        if (a.state === "DELETED") continue;
        resources.push({
          type: "firebaseApp",
          externalId: a.appId,
          name: a.displayName || (idField ? (a[idField] ?? a.appId) : a.appId),
          parent: pid,
          metadata: { platform: kind, appId: a.appId, packageName: a.packageName ?? null, bundleId: a.bundleId ?? null, projectId: pid },
        });
      }
    }

    // Hosting sites, custom domains, releases.
    const sites = await part(warnings, `${pid} hosting`, () =>
      g.list<{ name: string; defaultUrl?: string; type?: string; appId?: string }>("Firebase Hosting", `https://firebasehosting.googleapis.com/v1beta1/projects/${pid}/sites`, "sites"),
    );
    reads.hosting = sites.ok ? "verified" : sites.err.status;
    if (sites.ok) {
      for (const s of sites.value) {
        const siteId = s.name.split("/").pop()!;
        const domains = await part(warnings, `${siteId} domains`, () =>
          g.list<{ domainName: string; status?: string; provisioning?: { certStatus?: string } }>("Firebase Hosting", `https://firebasehosting.googleapis.com/v1beta1/sites/${siteId}/domains`, "domains"),
        );
        const releases = await part(warnings, `${siteId} releases`, () =>
          g.get<{ releases?: { name: string; type?: string; releaseTime?: string; releaseUser?: { email?: string }; version?: { status?: string; name?: string }; message?: string }[] }>(
            "Firebase Hosting",
            `https://firebasehosting.googleapis.com/v1beta1/sites/${siteId}/releases?pageSize=10`,
          ),
        );
        const custom = domains.ok ? domains.value.filter((d) => !/\.(web\.app|firebaseapp\.com)$/.test(d.domainName)) : [];
        const rel = releases.ok ? (releases.value.releases ?? []) : [];
        resources.push({
          type: "hostingSite",
          externalId: siteId,
          name: siteId,
          parent: pid,
          metadata: {
            projectId: pid,
            defaultUrl: s.defaultUrl ?? null,
            customDomains: domains.ok ? custom.map((d) => ({ domain: d.domainName, status: d.status ?? null, cert: d.provisioning?.certStatus ?? null })) : null,
            domainsStatus: domains.ok ? "verified" : domains.err.status,
            lastRelease: rel[0] ? { time: rel[0].releaseTime ?? null, actor: rel[0].releaseUser?.email ?? null, type: rel[0].type ?? null, status: rel[0].version?.status ?? null } : null,
            releasesStatus: releases.ok ? "verified" : releases.err.status,
          },
        });
        for (const d of custom) resources.push({ type: "domain", externalId: d.domainName.toLowerCase(), name: d.domainName.toLowerCase(), parent: pid, metadata: { source: "hosting", site: siteId } });
        for (const r of rel) {
          activities.push({
            key: `deploy:${r.name}`,
            resource: { type: "hostingSite", externalId: siteId },
            type: "deploy",
            actor: r.releaseUser?.email ?? "unknown",
            at: r.releaseTime ?? new Date(0).toISOString(),
            title: `${r.type === "ROLLBACK" ? "Rollback" : "Deploy"} to ${siteId}${r.message ? ` – ${r.message}` : ""}`,
            url: s.defaultUrl ?? null,
            details: { version: r.version?.name?.split("/").pop() ?? null, status: r.version?.status ?? null, type: r.type ?? null },
          });
        }
      }
    }

    Object.assign(reads, await databases(g, pid, resources, warnings));
    const rtdb = await part(warnings, `${pid} realtime database`, () =>
      g.list<{ name: string; databaseUrl?: string; type?: string; state?: string }>("Realtime Database Management", `https://firebasedatabase.googleapis.com/v1beta/projects/${p.projectNumber}/locations/-/instances`, "instances"),
    );
    reads.rtdb = rtdb.ok ? "verified" : rtdb.err.status;
    if (rtdb.ok) {
      for (const i of rtdb.value) {
        const id = i.name.split("/").pop()!;
        resources.push({ type: "database", externalId: `${pid}/rtdb/${id}`, name: id, parent: pid, metadata: { kind: "rtdb", url: i.databaseUrl ?? null, location: i.name.split("/")[3] ?? null, state: i.state ?? null, projectId: pid } });
      }
    }
  }
  return { resources, activities, warnings };
}

async function databases(g: Google, pid: string, resources: Found[], warnings: string[]) {
  const fs = await part(warnings, `${pid} firestore`, () =>
    g.get<{ databases?: { name: string; locationId?: string; type?: string; concurrencyMode?: string; databaseEdition?: string }[] }>("Firestore Admin", `https://firestore.googleapis.com/v1/projects/${pid}/databases`),
  );
  if (fs.ok) {
    for (const d of fs.value.databases ?? []) {
      const id = d.name.split("/").pop()!;
      resources.push({ type: "database", externalId: `${pid}/firestore/${id}`, name: id, parent: pid, metadata: { kind: "firestore", location: d.locationId ?? null, mode: d.type ?? null, edition: d.databaseEdition ?? null, projectId: pid } });
    }
  }
  const sql = await part(warnings, `${pid} cloud sql`, () => g.get<{ items?: { name: string; region?: string; databaseVersion?: string; state?: string }[] }>("Cloud SQL Admin", `https://sqladmin.googleapis.com/v1/projects/${pid}/instances`));
  if (sql.ok) {
    for (const i of sql.value.items ?? []) {
      resources.push({ type: "database", externalId: `${pid}/sql/${i.name}`, name: i.name, parent: pid, metadata: { kind: "cloudSql", location: i.region ?? null, version: i.databaseVersion ?? null, state: i.state ?? null, projectId: pid } });
    }
  }
  return { firestore: fs.ok ? ("verified" as const) : fs.err.status, sql: sql.ok ? ("verified" as const) : sql.err.status };
}

// ── Google Play (same service account) ───────────────────────────────

/** Package Play Console madhe nasel → Not Published (chuk nahi). Edit fakt vachayla, mag delete. */
export async function syncPlay(key: GcpKey, packages: { packageName: string; name: string }[]): Promise<SyncResult> {
  const g = new Google(key, ["https://www.googleapis.com/auth/androidpublisher"]);
  const resources: Found[] = [];
  const activities: FoundActivity[] = [];
  const warnings: string[] = [];
  const base = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications";
  for (const { packageName, name } of packages) {
    let edit: { id: string } | null = null;
    try {
      edit = await g.get<{ id: string }>("Android Publisher", `${base}/${packageName}/edits`, "POST", {});
      const tracks = await g.get<{ tracks?: { track: string; releases?: { name?: string; status?: string; versionCodes?: string[]; releaseNotes?: unknown }[] }[] }>(
        "Android Publisher",
        `${base}/${packageName}/edits/${edit.id}/tracks`,
      );
      const list = (tracks.tracks ?? []).map((t) => ({
        track: t.track,
        releases: (t.releases ?? []).map((r) => ({ name: r.name ?? null, status: r.status ?? null, versionCodes: r.versionCodes ?? [] })),
      }));
      const prod = list.find((t) => t.track === "production")?.releases.find((r) => r.status === "completed" || r.status === "inProgress");
      resources.push({
        type: "playApp",
        externalId: packageName,
        name,
        metadata: { packageName, tracks: list, live: !!prod, liveVersion: prod?.name ?? null },
        status: list.some((t) => t.releases.length) ? "verified" : "notPublished",
        statusDetail: list.some((t) => t.releases.length) ? undefined : "App exists in Play Console but has no release yet",
      });
    } catch (err) {
      const e = err instanceof ProviderError ? err : new ProviderError("syncFailed", String(err));
      // 404 / "not found" = Play madhe app nahi.
      const missing = /not found|404|Package not found/i.test(e.message);
      resources.push({ type: "playApp", externalId: packageName, name, metadata: { packageName }, status: missing ? "notPublished" : e.status, statusDetail: missing ? "Not in Play Console" : e.message });
      if (!missing) warnings.push(`${packageName}: ${e.message}`);
    } finally {
      if (edit) await g.get("Android Publisher", `${base}/${packageName}/edits/${edit.id}`, "DELETE").catch(() => undefined);
    }
  }
  return { resources, activities, warnings };
}

// ── GitHub ───────────────────────────────────────────────────────────

export interface GithubCreds {
  mode: "token" | "app";
  account: string;
  token?: string;
  appId?: string;
  installationId?: string;
  privateKey?: string;
}

function appJwt(appId: string, pem: string) {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iat: now - 60, exp: now + 540, iss: appId })}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(pem, "base64url")}`;
}

export class GitHub {
  private bearer: string | null = null;
  remaining: number | null = null;
  constructor(public creds: GithubCreds) {}

  private async auth() {
    if (this.bearer) return this.bearer;
    if (this.creds.mode === "token") return (this.bearer = this.creds.token!);
    const res = await http(`https://api.github.com/app/installations/${this.creds.installationId}/access_tokens`, {
      method: "POST",
      headers: { Authorization: `Bearer ${appJwt(this.creds.appId!, this.creds.privateKey!)}`, Accept: "application/vnd.github+json" },
    });
    const data = (await res.json().catch(() => ({}))) as { token?: string; message?: string };
    if (!res.ok || !data.token) throw new ProviderError(res.status === 404 || res.status === 401 ? "permissionDenied" : "syncFailed", `GitHub App: ${data.message ?? res.status}`);
    return (this.bearer = data.token);
  }

  async req<T>(path: string): Promise<{ data: T; res: Response }> {
    for (let i = 0; i < 3; i++) {
      const res = await http(path.startsWith("http") ? path : `https://api.github.com${path}`, {
        headers: { Authorization: `Bearer ${await this.auth()}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "multisarv-project-registry" },
      });
      this.remaining = Number(res.headers.get("x-ratelimit-remaining") ?? NaN);
      // Rate limit: reset paryant thamba (jast 60 s), mag punha.
      if ((res.status === 403 || res.status === 429) && res.headers.get("x-ratelimit-remaining") === "0") {
        const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000 - Date.now();
        if (reset > 60_000 || i === 2) throw new ProviderError("syncFailed", `GitHub rate limit reached; resets at ${new Date(Date.now() + reset).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} IST`);
        await sleep(Math.max(reset, 1000));
        continue;
      }
      const data = (res.status === 204 ? null : await res.json().catch(() => null)) as T;
      if (res.status === 401) throw new ProviderError("permissionDenied", "GitHub rejected the token (expired or revoked)");
      if (res.status === 403) throw new ProviderError("permissionDenied", `GitHub: ${(data as { message?: string })?.message ?? "forbidden"}`);
      return { data, res };
    }
    throw new ProviderError("syncFailed", "GitHub request failed");
  }

  async all<T>(path: string, pick?: (d: unknown) => T[]): Promise<T[]> {
    const out: T[] = [];
    let url: string | null = `${path}${path.includes("?") ? "&" : "?"}per_page=100`;
    for (let page = 0; url && page < 30; page++) {
      const { data, res }: { data: unknown; res: Response } = await this.req<unknown>(url);
      out.push(...(pick ? pick(data) : (data as T[])));
      url = /<([^>]+)>;\s*rel="next"/.exec(res.headers.get("link") ?? "")?.[1] ?? null;
    }
    return out;
  }
}

interface GRepo {
  id: number;
  name: string;
  full_name: string;
  html_url: string;
  private: boolean;
  visibility?: string;
  default_branch: string;
  pushed_at: string | null;
  archived: boolean;
  owner: { login: string };
}

export async function testGithub(creds: GithubCreds) {
  const gh = new GitHub(creds);
  if (creds.mode === "app") {
    const { data } = await gh.req<{ total_count: number }>("/installation/repositories?per_page=1");
    return { account: creds.account, repos: data.total_count };
  }
  const { data, res } = await gh.req<{ login: string }>("/user");
  if (!res.ok) throw new ProviderError("permissionDenied", "GitHub rejected the token");
  // Classic token madhe write scope asel tar nakar (fine-grained la header nasto).
  const scopes = res.headers.get("x-oauth-scopes");
  if (scopes && /(^|,\s*)(repo|public_repo|write:|admin:|delete_repo)/.test(scopes)) {
    throw new ProviderError("permissionDenied", `This token can write (${scopes}). Use a read-only fine-grained token.`);
  }
  return { account: creds.account, login: data.login };
}

async function listRepos(gh: GitHub): Promise<GRepo[]> {
  const account = gh.creds.account.toLowerCase();
  if (gh.creds.mode === "app") return gh.all<GRepo>("/installation/repositories", (d) => (d as { repositories: GRepo[] }).repositories);
  const mine = await gh.all<GRepo>("/user/repos?affiliation=owner,organization_member,collaborator");
  return mine.filter((r) => r.owner.login.toLowerCase() === account);
}

export async function repoDetails(gh: GitHub, r: GRepo): Promise<{ found: Found; activities: FoundActivity[] }> {
  const activities: FoundActivity[] = [];
  const meta: Record<string, unknown> = {
    repoId: r.id,
    fullName: r.full_name,
    url: r.html_url,
    visibility: r.visibility ?? (r.private ? "private" : "public"),
    defaultBranch: r.default_branch,
    pushedAt: r.pushed_at,
    archived: r.archived,
  };
  const commit = await gh.req<{ sha: string; html_url: string; commit: { message: string; author: { name: string; date: string } }; author?: { login?: string } }>(
    `/repos/${r.full_name}/commits/${encodeURIComponent(r.default_branch)}`,
  );
  if (commit.res.ok && commit.data) {
    const c = commit.data;
    meta.lastCommit = { sha: c.sha, message: c.commit.message.split("\n")[0].slice(0, 200), author: c.author?.login ?? c.commit.author.name, date: c.commit.author.date, url: c.html_url };
    activities.push({
      key: `commit:${r.id}:${c.sha}`,
      resource: { type: "repo", externalId: String(r.id) },
      type: "commit",
      actor: c.author?.login ?? c.commit.author.name,
      at: c.commit.author.date,
      title: `${r.name}: ${c.commit.message.split("\n")[0].slice(0, 160)}`,
      url: c.html_url,
      details: { sha: c.sha, branch: r.default_branch },
    });
  } else meta.lastCommit = null; // rikama repo
  const prs = await gh.req<unknown[]>(`/repos/${r.full_name}/pulls?state=open&per_page=1`);
  const last = /[?&]page=(\d+)>;\s*rel="last"/.exec(prs.res.headers.get("link") ?? "")?.[1];
  meta.openPrs = prs.res.ok ? (last ? Number(last) : (prs.data?.length ?? 0)) : null;
  const runs = await gh.req<{ workflow_runs?: { id: number; name: string; status: string; conclusion: string | null; updated_at: string; html_url: string; actor?: { login: string }; head_branch?: string }[] }>(
    `/repos/${r.full_name}/actions/runs?per_page=1`,
  );
  const run = runs.res.ok ? runs.data?.workflow_runs?.[0] : undefined;
  meta.lastRun = run ? { name: run.name, status: run.status, conclusion: run.conclusion, at: run.updated_at, url: run.html_url } : null;
  if (run) {
    activities.push({
      key: `run:${run.id}:${run.status}:${run.conclusion ?? ""}`,
      resource: { type: "repo", externalId: String(r.id) },
      type: "actionsRun",
      actor: run.actor?.login ?? "github-actions",
      at: run.updated_at,
      title: `${r.name}: ${run.name} ${run.conclusion ?? run.status}`,
      url: run.html_url,
      details: { branch: run.head_branch ?? null },
    });
  }
  return { found: { type: "repo", externalId: String(r.id), name: r.name, metadata: meta }, activities };
}

export async function syncGithub(creds: GithubCreds): Promise<SyncResult> {
  const gh = new GitHub(creds);
  const repos = await listRepos(gh);
  const resources: Found[] = [];
  const activities: FoundActivity[] = [];
  const warnings: string[] = [];
  for (const r of repos) {
    try {
      const d = await repoDetails(gh, r);
      resources.push(d.found);
      activities.push(...d.activities);
    } catch (err) {
      const e = err instanceof ProviderError ? err : new ProviderError("syncFailed", String(err));
      if (/rate limit/.test(e.message)) throw e;
      warnings.push(`${r.name}: ${e.message}`);
      resources.push({ type: "repo", externalId: String(r.id), name: r.name, metadata: { repoId: r.id, fullName: r.full_name, url: r.html_url, defaultBranch: r.default_branch, pushedAt: r.pushed_at }, status: e.status, statusDetail: e.message });
    }
  }
  return { resources, activities, warnings };
}

// ── App Store Connect ────────────────────────────────────────────────

export interface AscCreds {
  issuerId: string;
  keyId: string;
  privateKey: string;
}

function ascJwt(c: AscCreds) {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "ES256", kid: c.keyId, typ: "JWT" })}.${b64({ iss: c.issuerId, iat: now, exp: now + 1100, aud: "appstoreconnect-v1" })}`;
  const sig = createSign("SHA256").update(body).sign({ key: c.privateKey, dsaEncoding: "ieee-p1363" }, "base64url");
  return `${body}.${sig}`;
}

async function asc<T>(c: AscCreds, path: string): Promise<T> {
  let token: string;
  try {
    token = ascJwt(c);
  } catch {
    throw new ProviderError("permissionDenied", "The .p8 private key could not be read");
  }
  const res = await http(`https://api.appstoreconnect.apple.com${path}`, { headers: { Authorization: `Bearer ${token}` } });
  const data = (await res.json().catch(() => ({}))) as T & { errors?: { detail?: string }[] };
  if (res.status === 401 || res.status === 403) throw new ProviderError("permissionDenied", `App Store Connect: ${data.errors?.[0]?.detail ?? res.status}`);
  if (!res.ok) throw new ProviderError("syncFailed", `App Store Connect: ${data.errors?.[0]?.detail ?? res.status}`);
  return data;
}

export const testAsc = async (c: AscCreds) => ({ apps: (await asc<{ data: unknown[] }>(c, "/v1/apps?limit=1")).data.length });

/** Registered / TestFlight / In Review / Approved / Live — vegle vegle. */
function iosStage(state: string | null, hasBuild: boolean): string {
  if (state === "READY_FOR_SALE" || state === "READY_FOR_DISTRIBUTION") return "Live";
  if (state && ["PENDING_DEVELOPER_RELEASE", "PROCESSING_FOR_APP_STORE", "PENDING_APPLE_RELEASE", "ACCEPTED"].includes(state)) return "Approved";
  if (state && ["WAITING_FOR_REVIEW", "IN_REVIEW"].includes(state)) return "In Review";
  return hasBuild ? "TestFlight" : "Registered";
}

export async function syncAsc(c: AscCreds): Promise<SyncResult> {
  const apps = await asc<{ data: { id: string; attributes: { name: string; bundleId: string } }[] }>(c, "/v1/apps?limit=200");
  const resources: Found[] = [];
  const activities: FoundActivity[] = [];
  for (const a of apps.data) {
    const versions = await asc<{ data: { attributes: { versionString: string; appStoreState?: string; appVersionState?: string; createdDate?: string } }[] }>(c, `/v1/apps/${a.id}/appStoreVersions?limit=1`);
    const builds = await asc<{ data: { attributes: { version: string; processingState?: string; uploadedDate?: string } }[] }>(c, `/v1/builds?filter[app]=${a.id}&sort=-uploadedDate&limit=1`);
    const v = versions.data[0]?.attributes;
    const b = builds.data[0]?.attributes;
    const state = v?.appVersionState ?? v?.appStoreState ?? null;
    resources.push({
      type: "iosApp",
      externalId: a.id,
      name: a.attributes.name,
      metadata: { bundleId: a.attributes.bundleId, version: v?.versionString ?? null, state, stage: iosStage(state, !!b), latestBuild: b ? { version: b.version, processing: b.processingState ?? null, uploaded: b.uploadedDate ?? null } : null },
    });
    if (b?.uploadedDate) {
      activities.push({ key: `build:${a.id}:${b.version}`, resource: { type: "iosApp", externalId: a.id }, type: "storeRelease", actor: "App Store Connect", at: b.uploadedDate, title: `${a.attributes.name}: build ${b.version} uploaded` });
    }
  }
  return { resources, activities, warnings: [] };
}

// ── RDAP (domain expiry) ─────────────────────────────────────────────

/** Registrable domain (core.multisarv.com → multisarv.com; .co.in sarkhe 2-part TLD). */
export function apexOf(host: string): string {
  const parts = host.toLowerCase().replace(/\.$/, "").split(".");
  const two = ["co.in", "net.in", "org.in", "firm.in", "gen.in", "ind.in", "co.uk", "org.uk", "com.au"];
  const n = two.includes(parts.slice(-2).join(".")) ? 3 : 2;
  return parts.slice(-n).join(".");
}

let bootstrap: { at: number; services: [string[], string[]][] } | null = null;

/** IANA bootstrap: TLD cha RDAP server (rdap.org proxy automated clients la 403 deto). */
async function rdapServer(tld: string): Promise<string | null> {
  if (!bootstrap || Date.now() - bootstrap.at > 86_400_000) {
    const res = await http("https://data.iana.org/rdap/dns.json", { retries: 2 });
    if (!res.ok) return null;
    bootstrap = { at: Date.now(), services: ((await res.json()) as { services: [string[], string[]][] }).services };
  }
  const hit = bootstrap.services.find(([tlds]) => tlds.includes(tld));
  return hit?.[1][0]?.replace(/\/?$/, "/") ?? null;
}

export async function rdapExpiry(domain: string): Promise<{ expiry: string | null; registrar: string | null; status: DataStatus; detail?: string }> {
  try {
    const server = await rdapServer(domain.split(".").pop()!);
    if (!server) return { expiry: null, registrar: null, status: "notAvailable", detail: "This domain's registry has no RDAP service" };
    const res = await http(`${server}domain/${encodeURIComponent(domain)}`, { headers: { Accept: "application/rdap+json" }, retries: 2 });
    if (res.status === 404) return { expiry: null, registrar: null, status: "notAvailable", detail: "RDAP has no record for this domain" };
    if (!res.ok) return { expiry: null, registrar: null, status: "notAvailable", detail: `RDAP HTTP ${res.status}` };
    const d = (await res.json()) as { events?: { eventAction: string; eventDate: string }[]; entities?: { roles?: string[]; vcardArray?: [string, [string, unknown, string, string][]] }[] };
    const exp = d.events?.find((e) => e.eventAction === "expiration")?.eventDate ?? null;
    const reg = d.entities?.find((e) => e.roles?.includes("registrar"))?.vcardArray?.[1]?.find((v) => v[0] === "fn")?.[3] ?? null;
    return exp ? { expiry: exp, registrar: reg, status: "verified" } : { expiry: null, registrar: reg, status: "notAvailable", detail: "Registry does not publish the expiry date" };
  } catch (err) {
    return { expiry: null, registrar: null, status: "notAvailable", detail: String((err as Error).message) };
  }
}
