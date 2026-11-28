/**
 * CEO agent cha Claude account — Mac varcha `claude` login kinva Anthropic API key.
 *
 * Key Firestore madhe kadhich nahi: Google Secret Manager (`CEO_CLAUDE_API_KEY`, core project) madhe navin
 * version. Runner (ani pudhe cloud job) tithun vachto. `ceoSettings/claude` madhe fakt mode, shevatche 4 akshar ani
 * kon / kadhi — panel hech dakhavto. Function la key fakt lihita yete (vachaychi garaj nahi).
 */
import { GoogleAuth } from "google-auth-library";

import { audit, callable, db, fail, now, requireSuper } from "./shared.js";

export type ClaudeMode = "login" | "apiKey";

const SECRET = "CEO_CLAUDE_API_KEY";
const settings = () => db.collection("ceoSettings").doc("claude");
const KEY = /^sk-ant-[A-Za-z0-9_-]{20,300}$/;

const gauth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
const project = () => process.env.GCLOUD_PROJECT ?? process.env.GOOGLE_CLOUD_PROJECT ?? "multisarv-core";
const secretUrl = (suffix = "") => `https://secretmanager.googleapis.com/v1/projects/${project()}/secrets/${SECRET}${suffix}`;

/** Secret Manager REST — chuk zali tar log madhe karan, panel la sadha "save zali nahi". */
async function sm<T>(url: string, init: { method?: string; body?: unknown } = {}, okStatus: number[] = []): Promise<T | null> {
  const client = await gauth.getClient();
  const res = await client
    .request<T>({ url, method: (init.method ?? "GET") as "GET", data: init.body, validateStatus: () => true })
    .catch((err) => {
      console.error("secret manager", err);
      return fail("unavailable", "ceoKeySaveFailed");
    });
  if (okStatus.includes(res.status)) return null;
  if (res.status >= 300) {
    console.error("secret manager", res.status, JSON.stringify(res.data).slice(0, 500));
    fail("internal", "ceoKeySaveFailed");
  }
  return res.data;
}

/** Key khari ahe ka — `/v1/models` la tokens lagat nahit. */
async function checkKey(key: string) {
  const res = await fetch("https://api.anthropic.com/v1/models?limit=1", {
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01" },
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!res) fail("unavailable", "ceoKeyCheckFailed");
  if (res!.status === 401 || res!.status === 403) fail("invalid-argument", "ceoKeyInvalid");
  if (!res!.ok) fail("unavailable", "ceoKeyCheckFailed");
}

/** Juni enabled versions destroy — ekach chalu key rahte. */
async function destroyOld(keep: string | null) {
  const list = await sm<{ versions?: { name: string }[] }>(`${secretUrl("/versions")}?filter=state:ENABLED`, {}, [404]);
  for (const v of list?.versions ?? []) {
    if (v.name !== keep) await sm(`https://secretmanager.googleapis.com/v1/${v.name}:destroy`, { method: "POST", body: {} });
  }
}

export const ceoSetClaudeKey = callable<{ key?: string }>(async (req) => {
  const by = await requireSuper(req);
  const key = typeof req.data.key === "string" ? req.data.key.trim() : "";
  if (!KEY.test(key)) fail("invalid-argument", "ceoKeyFormat");
  await checkKey(key);

  // Pahilyanda secret nasel tar banva (409 = adhich ahe).
  await sm(`https://secretmanager.googleapis.com/v1/projects/${project()}/secrets?secretId=${SECRET}`, {
    method: "POST",
    body: { replication: { automatic: {} }, labels: { owner: "ceo-agent" } },
  }, [409]);
  const version = await sm<{ name: string }>(secretUrl(":addVersion"), {
    method: "POST",
    body: { payload: { data: Buffer.from(key, "utf8").toString("base64") } },
  });
  await destroyOld(version!.name);

  await settings().set({
    mode: "apiKey" satisfies ClaudeMode,
    hasKey: true,
    last4: key.slice(-4),
    version: version!.name.split("/").pop(),
    setBy: by.uid,
    setByName: by.me.name,
    setAt: now(),
    updatedAt: now(),
  }, { merge: true });
  await audit(by, "ceo.claudeKey.set", { uid: by.uid, email: by.me.email }, { last4: key.slice(-4) });
  return { last4: key.slice(-4) };
});

export const ceoClaudeMode = callable<{ mode?: string }>(async (req) => {
  const by = await requireSuper(req);
  const mode = req.data.mode as ClaudeMode;
  if (mode !== "login" && mode !== "apiKey") fail("invalid-argument", "ceoBadAction");
  const cur = (await settings().get()).data();
  if (mode === "apiKey" && cur?.hasKey !== true) fail("failed-precondition", "ceoKeyMissing");
  // Cloud madhe Claude login nahi — tithe fakt API key.
  if (mode === "login" && cur?.runner === "cloud") fail("failed-precondition", "ceoCloudNeedsKey");
  await settings().set({ mode, updatedAt: now() }, { merge: true });
  await audit(by, "ceo.claudeMode", { uid: by.uid, email: by.me.email }, { mode });
  return { ok: true };
});

/** Kaam kuthe — Mac runner kinva cloud (GitHub Actions). Cloud = API key mode. */
export const ceoRunnerWhere = callable<{ runner?: string }>(async (req) => {
  const by = await requireSuper(req);
  const runner = req.data.runner;
  if (runner !== "mac" && runner !== "cloud") fail("invalid-argument", "ceoBadAction");
  if (runner === "cloud" && (await settings().get()).get("hasKey") !== true) fail("failed-precondition", "ceoKeyMissing");
  await settings().set({ runner, ...(runner === "cloud" && { mode: "apiKey" satisfies ClaudeMode }), updatedAt: now() }, { merge: true });
  await audit(by, "ceo.runner", { uid: by.uid, email: by.me.email }, { runner });
  return { ok: true };
});

export const ceoRemoveClaudeKey = callable(async (req) => {
  const by = await requireSuper(req);
  await destroyOld(null);
  await settings().set({ mode: "login" satisfies ClaudeMode, runner: "mac", hasKey: false, last4: null, version: null, updatedAt: now() }, { merge: true });
  await audit(by, "ceo.claudeKey.remove", { uid: by.uid, email: by.me.email });
  return { ok: true };
});
