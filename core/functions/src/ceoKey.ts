/**
 * CEO agent cha Claude account — Anthropic API key (`sk-ant-api…`, per-token kharch) kinva Claude subscription
 * token (`sk-ant-oat…`, laptop var `claude setup-token` ne; subscription chya limit madhe chalto).
 *
 * Key Firestore madhe kadhich nahi: Google Secret Manager (`CEO_CLAUDE_API_KEY`, core project) madhe navin
 * version. Cloud job tithun vachto. `ceoSettings/claude` madhe fakt shevatche 4 akshar, version ani
 * kon / kadhi — panel hech dakhavto. Function la key fakt lihita yete (vachaychi garaj nahi).
 */
import { GoogleAuth } from "google-auth-library";

import { audit, callable, db, fail, now, requireMaster } from "./shared.js";

const SECRET = "CEO_CLAUDE_API_KEY";
const settings = () => db.collection("ceoSettings").doc("claude");
const KEY = /^sk-ant-[A-Za-z0-9_-]{20,300}$/;
/** Subscription token — Claude Code `CLAUDE_CODE_OAUTH_TOKEN` mhanun vaparto. */
const isSubscription = (key: string) => key.startsWith("sk-ant-oat");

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
  const by = await requireMaster(req);
  const key =typeof req.data.key === "string" ? req.data.key.trim() : "";
  if (!KEY.test(key)) fail("invalid-argument", "ceoKeyFormat");
  const kind = isSubscription(key) ? "subscription" : "apiKey";
  // API key Anthropic kadun tapasta yete. Subscription token la tasa sadha check nahi — format barobar asel tar
  // save; chukicha asel tar pahilya command chya log madhe Claude Code login error dakhavto.
  if (kind === "apiKey") await checkKey(key);

  // Adhi version add kara; secret nasel (404) tarach banva. Function la fakt ya secret var
  // "Secret Version Manager" role ahe — secret adhich asla tari Google create la 403 deto, 409 nahi.
  const addVersion = () =>
    sm<{ name: string }>(secretUrl(":addVersion"), {
      method: "POST",
      body: { payload: { data: Buffer.from(key, "utf8").toString("base64") } },
    }, [404]);
  let version = await addVersion();
  if (!version) {
    await sm(`https://secretmanager.googleapis.com/v1/projects/${project()}/secrets?secretId=${SECRET}`, {
      method: "POST",
      body: { replication: { automatic: {} }, labels: { owner: "ceo-agent" } },
    }, [409]);
    version = await addVersion();
    if (!version) fail("internal", "ceoKeySaveFailed");
  }
  await destroyOld(version!.name);

  await settings().set({
    mode: kind,
    runner: "cloud",
    hasKey: true,
    last4: key.slice(-4),
    version: version!.name.split("/").pop(),
    setBy: by.uid,
    setByName: by.me.name,
    setAt: now(),
    updatedAt: now(),
  }, { merge: true });
  await audit(by, "ceo.claudeKey.set", { uid: by.uid, email: by.me.email }, { last4: key.slice(-4), kind });
  return { last4: key.slice(-4), kind };
});

export const ceoRemoveClaudeKey = callable(async (req) => {
  const by = await requireMaster(req);
  await destroyOld(null);
  await settings().set({ hasKey: false, last4: null, version: null, updatedAt: now() }, { merge: true });
  await audit(by, "ceo.claudeKey.remove", { uid: by.uid, email: by.me.email });
  return { ok: true };
});

let keyCache: { version: string; key: string } | null = null;

/**
 * The saved Claude key, for Sarvi chat (server-side Messages API calls). Same secret and version the cloud runner reads.
 * If this service account may not read the secret, this returns null — Sarvi then tells the owner in chat.
 */
export async function readClaudeKey(): Promise<{ key: string; subscription: boolean } | null> {
  const d = (await db.collection("ceoSettings").doc("claude").get()).data() ?? {};
  const version = d.hasKey === true && typeof d.version === "string" ? d.version : null;
  if (!version) return null;
  if (keyCache?.version !== version) {
    try {
      const client = await gauth.getClient();
      const res = await client.request<{ payload: { data: string } }>({ url: secretUrl(`/versions/${version}:access`), validateStatus: () => true });
      if (res.status !== 200) {
        console.error("claude key read", res.status);
        return null;
      }
      keyCache = { version, key: Buffer.from(res.data.payload.data, "base64").toString("utf8") };
    } catch (err) {
      console.error("claude key read", err);
      return null;
    }
  }
  return { key: keyCache.key, subscription: isSubscription(keyCache.key) };
}
