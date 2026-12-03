/**
 * Claude fakt API key ne — panel madhe takleli key Google Secret Manager (`CEO_CLAUDE_API_KEY`, core project)
 * madhe; `ceoSettings/claude.version` kontya version ne te sangto. Pratyek `claude` chalvnyapurvi `claudeEnv()`.
 * (Mac / subscription login aata vaparat nahi — sagla kaam cloud job madhe.)
 */
import { GoogleAuth } from "google-auth-library";

import { db, PROJECT_ID } from "./firebase.ts";

const gauth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
let cached: { version: string; key: string; last4: string } | null = null;

async function current(): Promise<{ version: string; key: string; last4: string }> {
  const d = (await db.collection("ceoSettings").doc("claude").get()).data() ?? {};
  const version = d.hasKey === true && typeof d.version === "string" ? d.version : null;
  if (!version) throw new Error("Claude API key nahi — CEO screen var Claude account → API key taka.");
  if (cached?.version === version) return cached;
  const client = await gauth.getClient();
  const url = `https://secretmanager.googleapis.com/v1/projects/${PROJECT_ID}/secrets/CEO_CLAUDE_API_KEY/versions/${version}:access`;
  const res = await client.request<{ payload: { data: string } }>({ url, validateStatus: () => true });
  if (res.status !== 200) throw new Error(`Claude API key Secret Manager madhun milali nahi (${res.status}).`);
  const key = Buffer.from(res.data.payload.data, "base64").toString("utf8");
  cached = { version, key, last4: String(d.last4 ?? key.slice(-4)) };
  return cached;
}

/** Log madhe — kontya key ne. */
export async function claudeLabel(): Promise<string> {
  return current()
    .then((c) => `API key …${c.last4}`)
    .catch((e: Error) => e.message);
}

/** `claude` process la env — key `ANTHROPIC_API_KEY` mhanun. */
export async function claudeEnv(): Promise<NodeJS.ProcessEnv> {
  return { ...process.env, ANTHROPIC_API_KEY: (await current()).key };
}
