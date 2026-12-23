/**
 * DEV-000223 — the GitHub token Sarvi and the Core functions use (dispatch the ceo-task workflow, list repos).
 *
 * It lives in Google Secret Manager (`CEO_GITHUB_TOKEN`, core project), never in Firestore or the browser.
 * Functions do NOT bind it as a Firebase secret (that pins a version at deploy time): they read
 * `versions/latest` at runtime through `readGithubToken()`. So a new version saved in Settings works at once,
 * and a functions deploy can never re-pin an old version. `ceoSettings/github` keeps only the last 4 characters,
 * the account name and who / when.
 */
import { GoogleAuth } from "google-auth-library";

import { audit, callable, db, fail, now, requireMaster } from "./shared.js";

const SECRET = "CEO_GITHUB_TOKEN";
const settings = () => db.collection("ceoSettings").doc("github");
const gauth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
const project = () => process.env.GCLOUD_PROJECT ?? process.env.GOOGLE_CLOUD_PROJECT ?? "multisarv-core";
const secretUrl = (suffix = "") => `https://secretmanager.googleapis.com/v1/projects/${project()}/secrets/${SECRET}${suffix}`;
const WORKFLOW_REPO = process.env.CEO_WORKFLOW_REPO ?? "multisarv14/MultiSarv-Core";
/** Classic (`ghp_`), fine-grained (`github_pat_`), OAuth / app tokens — plain printable characters only. */
const TOKEN = /^[A-Za-z0-9_]{20,255}$/;

/** Short cache only (one instance serves many calls); a new version is picked up within seconds. */
const CACHE_MS = 10_000;
let cache: { token: string; at: number } | null = null;

/** The newest enabled token, read from Secret Manager now. Throws a message without any token text. */
export async function readGithubToken(force = false): Promise<string> {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.token;
  const client = await gauth.getClient();
  const res = await client
    .request<{ payload: { data: string } }>({ url: secretUrl("/versions/latest:access"), validateStatus: () => true })
    .catch((err: unknown) => {
      console.error("github token read", err instanceof Error ? err.message : "network");
      return null;
    });
  if (!res || res.status !== 200) {
    console.error("github token read", res?.status ?? "no response");
    throw new Error(`GitHub token could not be read from Secret Manager (${res?.status ?? "network"}). Check Settings > Integrations > GitHub.`);
  }
  const token = Buffer.from(res.data.payload.data, "base64").toString("utf8").trim();
  cache = { token, at: Date.now() };
  return token;
}

/** Authorization headers for GitHub REST calls, always with the latest token. */
export async function githubHeaders(): Promise<Record<string, string>> {
  return { Authorization: `Bearer ${await readGithubToken()}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
}

/** Secret Manager REST — details go to the log (never the token), the panel gets a plain message. */
async function sm<T>(url: string, init: { method?: string; body?: unknown } = {}, okStatus: number[] = []): Promise<T | null> {
  const client = await gauth.getClient();
  const res = await client
    .request<T>({ url, method: (init.method ?? "GET") as "GET", data: init.body, validateStatus: () => true })
    .catch((err: unknown) => {
      console.error("secret manager", err instanceof Error ? err.message : "network");
      return fail("unavailable", "ceoKeySaveFailed");
    });
  if (okStatus.includes(res.status)) return null;
  if (res.status >= 300) {
    console.error("secret manager", res.status, JSON.stringify(res.data).slice(0, 300));
    fail("internal", "ceoKeySaveFailed");
  }
  return res.data;
}

type TestResult = { ok: boolean; login?: string; scopes?: string; expires?: string; error?: string };

/** Calls GitHub with the stored token: who it is, which scopes, and whether it can reach the workflow repo. */
async function testToken(token: string): Promise<TestResult> {
  const headers = { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "multisarv-core" };
  const user = await fetch("https://api.github.com/user", { headers, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!user) return { ok: false, error: "GitHub could not be reached (network or timeout)." };
  if (user.status === 401) return { ok: false, error: "401 Bad credentials — the token is wrong, revoked or expired." };
  if (user.status === 403) return { ok: false, error: `403 — GitHub refused the token (${((await user.json().catch(() => ({}))) as { message?: string }).message ?? "rate limit or missing permission"}).` };
  if (!user.ok) return { ok: false, error: `GitHub answered ${user.status}.` };
  const login = ((await user.json().catch(() => ({}))) as { login?: string }).login;
  const scopes = user.headers.get("x-oauth-scopes") ?? undefined;
  const expires = user.headers.get("github-authentication-token-expiration") ?? undefined;
  const repo = await fetch(`https://api.github.com/repos/${WORKFLOW_REPO}/actions/workflows/ceo-task.yml`, { headers, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!repo?.ok) {
    const why = !repo ? "network" : repo.status === 404 ? "404 — no access to the repository or the ceo-task workflow is missing (token needs Actions: read & write)" : `${repo.status}`;
    return { ok: false, login, scopes, expires, error: `Token is valid, but ${WORKFLOW_REPO} cannot be used: ${why}.` };
  }
  return { ok: true, login, scopes, expires };
}

/** Master only (DEV-000231). Never returns the token — only the last 4 characters. */
export const githubTokenStatus = callable(async (req) => {
  await requireMaster(req);
  const d = (await settings().get()).data() ?? {};
  return {
    hasToken: d.hasToken === true,
    last4: (d.last4 as string | null) ?? null,
    account: (d.account as string | null) ?? null,
    version: (d.version as string | null) ?? null,
    setByName: (d.setByName as string | null) ?? null,
    setAt: d.setAt?.toMillis?.() ?? null,
    scopesNote: (d.scopesNote as string | null) ?? null,
    lastTest: d.lastTest ? { ...d.lastTest, at: d.lastTest.at?.toMillis?.() ?? null } : null,
  };
});

export const githubTokenSet = callable<{ token?: string; account?: string; scopesNote?: string }>(async (req) => {
  const by = await requireMaster(req);
  const token = typeof req.data.token === "string" ? req.data.token.trim() : "";
  if (!TOKEN.test(token)) fail("invalid-argument", "githubTokenFormat");
  const account = typeof req.data.account === "string" ? req.data.account.trim().slice(0, 80) : "";
  const scopesNote = typeof req.data.scopesNote === "string" ? req.data.scopesNote.trim().slice(0, 300) : "";

  // Add the new version first (create the secret only if it does not exist yet). Older versions stay enabled.
  const add = () => sm<{ name: string }>(secretUrl(":addVersion"), { method: "POST", body: { payload: { data: Buffer.from(token, "utf8").toString("base64") } } }, [404]);
  let version = await add();
  if (!version) {
    await sm(`https://secretmanager.googleapis.com/v1/projects/${project()}/secrets?secretId=${SECRET}`, { method: "POST", body: { replication: { automatic: {} }, labels: { owner: "ceo-agent" } } }, [409]);
    version = await add();
    if (!version) fail("internal", "ceoKeySaveFailed");
  }
  cache = null;
  await settings().set(
    { hasToken: true, last4: token.slice(-4), account: account || null, scopesNote: scopesNote || null, version: version!.name.split("/").pop(), setBy: by.uid, setByName: by.me.name, setAt: now(), updatedAt: now(), lastTest: null },
    { merge: true },
  );
  await audit(by, "ceo.githubToken.set", { uid: by.uid, email: by.me.email }, { last4: token.slice(-4), account: account || null, version: version!.name.split("/").pop() });
  return { last4: token.slice(-4) };
});

export const githubTokenTest = callable(async (req) => {
  const by = await requireMaster(req);
  let result: TestResult;
  try {
    result = await testToken(await readGithubToken(true));
  } catch (err) {
    result = { ok: false, error: err instanceof Error ? err.message : "Token could not be read." };
  }
  await settings().set({ lastTest: { ok: result.ok, login: result.login ?? null, scopes: result.scopes ?? null, expires: result.expires ?? null, error: result.error ?? null, at: now() } }, { merge: true });
  await audit(by, "ceo.githubToken.test", { uid: by.uid, email: by.me.email }, { ok: result.ok, error: result.error ?? null });
  return result;
});
