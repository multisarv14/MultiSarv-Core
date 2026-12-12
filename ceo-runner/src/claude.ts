/** Claude Code headless (`claude -p`) — panel madhe takleli API key ne (`auth.ts`). */
import { spawn } from "node:child_process";
import path from "node:path";

import { claudeEnv } from "./auth.ts";
import { db, now } from "./firebase.ts";

const CLAUDE = process.env.CLAUDE_BIN || "claude";
const MODEL = process.env.CEO_MODEL; // nasel tar Claude Code cha default

/** Agent la fakt edit + checks; commit / push / deploy runner swatah karto (approve nantar). */
const ALLOWED = [
  "Read",
  "Edit",
  "Write",
  "Glob",
  "Grep",
  "Bash(npm run:*)",
  "Bash(npm --prefix:*)",
  "Bash(npx tsc:*)",
  "Bash(flutter analyze:*)",
  "Bash(flutter pub get:*)",
  "Bash(flutter test:*)",
  "Bash(dart format:*)",
  "Bash(dart fix:*)",
  "Bash(git status:*)",
  "Bash(git diff:*)",
  "Bash(git log:*)",
  "Bash(ls:*)",
];
const DENIED = ["Bash(git push:*)", "Bash(git commit:*)", "Bash(git merge:*)", "Bash(firebase:*)", "Bash(rm -rf:*)"];

async function spawnClaude(args: string[], cwd: string, input: string, onLine: (line: string) => void) {
  const env = await claudeEnv();
  return new Promise<number>((resolve) => {
    const p = spawn(CLAUDE, args, { cwd, env });
    let buf = "";
    let err = "";
    p.stdout.on("data", (chunk: Buffer) => {
      buf += chunk.toString();
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      lines.forEach((l) => l.trim() && onLine(l));
    });
    p.stderr.on("data", (c: Buffer) => (err = (err + c.toString()).slice(-4000)));
    p.on("error", (e) => {
      err += String(e);
      resolve(127);
    });
    p.on("close", (code) => {
      if (buf.trim()) onLine(buf);
      if (code && err) console.error(err);
      resolve(code ?? 1);
    });
    p.stdin.end(input);
  });
}

/** `rate_limit_event` jo Claude Code stream madhe deto — plan chi 5-hour / weekly limit. Nasleli value anuman karat nahi. */
interface RateLimitInfo {
  rateLimitType?: string;
  status?: string;
  utilization?: number;
  resetsAt?: number;
}

/** Panel che "Claude usage" — `ceoSettings/usage`. Fakt Claude ne dilelya values; nasleli field lihit nahi. */
async function saveUsage(i: RateLimitInfo) {
  // Fakt field *nave* ani limit type log hotat — kadhich values / tokens nahit.
  console.log(`ℹ rate_limit_event type=${String(i.rateLimitType)} fields=${Object.keys(i).sort().join(",")}`);
  const key = i.rateLimitType === "five_hour" ? "fiveHour" : i.rateLimitType === "seven_day" ? "sevenDay" : null;
  if (!key) return;
  const win: Record<string, unknown> = { seenAt: now(), fields: Object.keys(i).sort() };
  if (typeof i.utilization === "number") win.utilization = i.utilization;
  if (typeof i.resetsAt === "number") win.resetsAt = new Date(i.resetsAt * 1000);
  if (typeof i.status === "string") win.status = i.status;
  await db.collection("ceoSettings").doc("usage").set({ [key]: win, updatedAt: now() }, { merge: true }).catch(() => {});
}

export interface AgentResult {
  text: string;
  ok: boolean;
}

/** Ek tool call → ek chhoti line (panel var "kay chalu ahe"). */
function describe(block: { type: string; name?: string; input?: Record<string, unknown>; text?: string }, cwd: string) {
  const file = (v: unknown) => (typeof v === "string" ? path.relative(cwd, v) || v : "");
  if (block.type === "text") return block.text?.trim() ? `💬 ${block.text.trim().slice(0, 160)}` : null;
  if (block.type !== "tool_use") return null;
  const i = block.input ?? {};
  switch (block.name) {
    case "Edit":
    case "Write":
      return `✏️ ${file(i.file_path)}`;
    case "Read":
      return `📖 ${file(i.file_path)}`;
    case "Grep":
    case "Glob":
      return `🔎 ${String(i.pattern ?? "")}`;
    case "Bash":
      return `$ ${String(i.command ?? "").slice(0, 120)}`;
    default:
      return `🔧 ${block.name}`;
  }
}

/**
 * Agent chalva. Pahilyanda `--session-id`, follow-up la `--resume` — mhanje "ajun he badal"
 * mhantla ki agent la adhicha sagla context (project, kelele badal) athvto.
 */
export async function runAgent(opts: {
  cwd: string;
  prompt: string;
  system: string;
  sessionId: string;
  resume: boolean;
  onProgress: (line: string) => void;
}): Promise<AgentResult> {
  const args = [
    "-p",
    "--output-format", "stream-json",
    "--verbose",
    "--permission-mode", "acceptEdits",
    "--allowedTools", ALLOWED.join(","),
    "--disallowedTools", DENIED.join(","),
    "--append-system-prompt", opts.system,
    ...(opts.resume ? ["--resume", opts.sessionId] : ["--session-id", opts.sessionId]),
    ...(MODEL ? ["--model", MODEL] : []),
  ];
  let result: AgentResult = { text: "", ok: false };
  const code = await spawnClaude(args, opts.cwd, opts.prompt, (line) => {
    let ev: { type?: string; message?: { content?: unknown[] }; result?: string; is_error?: boolean; rate_limit_info?: RateLimitInfo };
    try {
      ev = JSON.parse(line);
    } catch {
      return;
    }
    if (ev.type === "assistant") {
      for (const b of (ev.message?.content ?? []) as Parameters<typeof describe>[0][]) {
        const d = describe(b, opts.cwd);
        if (d) opts.onProgress(d);
      }
    } else if (ev.type === "result") {
      result = { text: ev.result ?? "", ok: !ev.is_error };
    } else if (ev.type === "rate_limit_event" && ev.rate_limit_info) {
      void saveUsage(ev.rate_limit_info);
    }
  });
  if (code !== 0 && result.ok) result.ok = false;
  return result;
}

/**
 * Ek prashna, JSON uttar. Default: tools nahit, swast model (project olkhne, shikne).
 * `read: true` — repo vachayla Read / Glob / Grep ani agent cha model (juna repo jodtana config).
 */
export async function askJson<T>(prompt: string, schema: object, cwd: string, opts: { read?: boolean } = {}): Promise<T | null> {
  const model = opts.read ? MODEL : process.env.CEO_ROUTER_MODEL || "haiku";
  const tools = opts.read ? ["--allowedTools", "Read,Glob,Grep", "--disallowedTools", "Bash,Edit,Write"] : ["--tools", ""];
  const args = ["-p", "--output-format", "json", ...(model ? ["--model", model] : []), ...tools, "--json-schema", JSON.stringify(schema)];
  let out = "";
  const code = await spawnClaude(args, cwd, prompt, (l) => (out += l));
  if (code !== 0) return null;
  try {
    const j = JSON.parse(out);
    return (j.structured_output ?? JSON.parse(j.result)) as T;
  } catch {
    return null;
  }
}
