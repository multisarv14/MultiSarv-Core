/**
 * Claude kasa chalvaycha — panel cha `ceoSettings/claude` tharavto:
 *  - `login`  → ya Mac cha `claude` login (subscription);
 *  - `apiKey` → Secret Manager `CEO_CLAUDE_API_KEY` (panel madhe takleli key), `ANTHROPIC_API_KEY` mhanun.
 * Pratyek `claude` chalvnyapurvi `claudeEnv()` — mode / key badalli tar pudhchya call la lagu.
 */
import { GoogleAuth } from "google-auth-library";

import { claudeLogin } from "./claude.ts";
import { db, PROJECT_ID } from "./firebase.ts";

type Mode = "login" | "apiKey";
interface Settings {
  mode: Mode;
  version: string | null;
  last4: string | null;
}

let settings: Settings = { mode: "login", version: null, last4: null };
let ready: Promise<void>;
{
  let resolve!: () => void;
  ready = new Promise<void>((r) => (resolve = r));
  db.collection("ceoSettings")
    .doc("claude")
    .onSnapshot(
      (snap) => {
        const d = snap.data() ?? {};
        settings = {
          mode: d.mode === "apiKey" && d.hasKey === true ? "apiKey" : "login",
          version: typeof d.version === "string" ? d.version : null,
          last4: typeof d.last4 === "string" ? d.last4 : null,
        };
        resolve();
      },
      (err) => {
        console.error("✘ ceoSettings", err);
        resolve();
      },
    );
}

const gauth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
let cached: { version: string; key: string } | null = null;

async function readKey(version: string): Promise<string> {
  if (cached?.version === version) return cached.key;
  const client = await gauth.getClient();
  const url = `https://secretmanager.googleapis.com/v1/projects/${PROJECT_ID}/secrets/CEO_CLAUDE_API_KEY/versions/${version}:access`;
  const res = await client.request<{ payload: { data: string } }>({ url, validateStatus: () => true });
  if (res.status !== 200) {
    throw new Error(`Claude API key Secret Manager madhun milali nahi (${res.status}). Ya Mac chya Google account la "Secret Manager Secret Accessor" lagto.`);
  }
  const key = Buffer.from(res.data.payload.data, "base64").toString("utf8");
  cached = { version, key };
  return key;
}

/** Sadhya kontya account ne — panel var / log madhe dakhavayla. */
export async function claudeLabel(): Promise<string> {
  await ready;
  return settings.mode === "apiKey" ? `API key …${settings.last4 ?? ""}` : `Claude login (${claudeLogin().label})`;
}

/** `claude` process la env — mode nusar key ghalto kinva kadhto. */
export async function claudeEnv(): Promise<NodeJS.ProcessEnv> {
  await ready;
  if (settings.mode === "apiKey" && settings.version) {
    return { ...process.env, ANTHROPIC_API_KEY: await readKey(settings.version) };
  }
  if (!claudeLogin().loggedIn) {
    throw new Error("Ya Mac var Claude login nahi. Panel var API key taka kinva Mac var `claude` → /login kara.");
  }
  // Login mode madhe `.env` madhli juni key chukun vaparli jau naye.
  const { ANTHROPIC_API_KEY: _drop, ...env } = process.env;
  return env;
}
