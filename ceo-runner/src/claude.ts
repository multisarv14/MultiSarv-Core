/** Claude Code headless (`claude -p`) — panel madhe takleli API key ne (`auth.ts`). */
import { spawn } from "node:child_process";
import path from "node:path";

import { claudeEnv } from "./auth.ts";
import { FieldValue } from "firebase-admin/firestore";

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
  "Bash(git fetch origin main)",
  "Bash(git rebase origin/main)",
  "Bash(python3 -I /tmp/iconscript/gen_icons.py:*)",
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

/** Model aliases the panel may choose (`claude --help` lists the aliases fable / opus / sonnet). Anything else is ignored. */
export const MODELS = ["sonnet", "opus", "fable"] as const;
/** Effort levels offered in the panel; the CLI also knows xhigh / max (`claude --effort`). */
export const EFFORTS = ["low", "medium", "high"] as const;
const pick = <T extends string>(v: unknown, list: readonly T[]): T | undefined => (list.includes(v as T) ? (v as T) : undefined);

async function spawnClaude(args: string[], cwd: string, input: string, onLine: (line: string) => void, signal?: AbortSignal) {
  const env = await claudeEnv();
  return new Promise<number>((resolve) => {
    const p = spawn(CLAUDE, args, { cwd, env });
    // Stop button: kill the process; the caller sees `signal.aborted`.
    const stop = () => p.kill("SIGTERM");
    if (signal?.aborted) stop();
    else signal?.addEventListener("abort", stop, { once: true });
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
      signal?.removeEventListener("abort", stop);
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
async function saveUsage(i: RateLimitInfo): Promise<boolean> {
  // Fakt field *nave* ani limit type log hotat — kadhich values / tokens nahit.
  console.log(`ℹ rate_limit_event type=${String(i.rateLimitType)} fields=${Object.keys(i).sort().join(",")}`);
  const key = i.rateLimitType === "five_hour" ? "fiveHour" : i.rateLimitType === "seven_day" ? "sevenDay" : null;
  if (!key) return false;
  // DEV-000186: the write is a deep merge, so a field this event does not carry would keep its OLD value (a 99% from
  // before, shown with a fresh time). Every field the event lacks is deleted: no number is better than an old one.
  const win: Record<string, unknown> = { seenAt: now(), fields: Object.keys(i).sort() };
  win.utilization = typeof i.utilization === "number" ? i.utilization : FieldValue.delete();
  win.resetsAt = typeof i.resetsAt === "number" ? new Date(i.resetsAt * 1000) : FieldValue.delete();
  win.status = typeof i.status === "string" ? i.status : FieldValue.delete();
  return db.collection("ceoSettings").doc("usage").set({ [key]: win, updatedAt: now() }, { merge: true }).then(() => true, () => false);
}

/**
 * Usage probe (DEV-000178): one tiny Claude call with no tools, only to receive the `rate_limit_event` the stream
 * carries. Run by the "CEO usage" workflow (scheduler / Refresh button), so the reading no longer depends on a
 * task running. UNVERIFIED until a real run: whether Claude sends the event for every call and for both windows.
 * Windows Claude did not report stay as they were (the panel marks them old once their reset time has passed).
 */
export async function probeUsage(): Promise<{ saved: number; code: number }> {
  const args = ["-p", "--output-format", "stream-json", "--verbose", "--model", process.env.CEO_ROUTER_MODEL || "haiku", "--tools", ""];
  const saves: Promise<boolean>[] = [];
  const code = await spawnClaude(args, process.cwd(), "Reply with the single word: ok", (line) => {
    try {
      const ev = JSON.parse(line) as { type?: string; rate_limit_info?: RateLimitInfo };
      if (ev.type === "rate_limit_event" && ev.rate_limit_info) saves.push(saveUsage(ev.rate_limit_info));
    } catch {
      /* not JSON */
    }
  });
  return { saved: (await Promise.all(saves)).filter(Boolean).length, code };
}

export interface AgentResult {
  text: string;
  ok: boolean;
  /** Claude stopped because the plan's usage limit was reached. `resetsAt` only if Claude reported it (never guessed). */
  limit?: { resetsAt: Date | null };
  /** The Stop button killed this run. */
  stopped?: boolean;
  /** Model name Claude reported in its `system`/`init` event (field name unverified — `null` if not seen). */
  model?: string | null;
  /** DEV-000172: cost (USD) Claude reported for this run (`total_cost_usd` of the `result` event). Absent = not reported, never estimated. */
  costUsd?: number;
  /** DEV-000172: wall-clock time of this run in ms (measured by the runner). */
  ms: number;
  /** DEV-000221: commands Claude wanted to run but that were blocked because they need the owner's approval (`permission_denials` of the `result` event; the field name is unverified against a real run). */
  blocked?: string[];
}

/**
 * Usage-limit stop. Signals (UNVERIFIED against a real limit hit — the field names come from Claude Code's stream
 * and may differ): a `rate_limit_event` whose status is `rejected`, or a failed result whose text says the limit was reached.
 */
const LIMIT_TEXT = /usage limit|limit reached|rate limit|limit will reset/i;
function limitFrom(rejected: RateLimitInfo | null, text: string, ok: boolean): AgentResult["limit"] {
  if (ok) return undefined;
  if (!rejected && !LIMIT_TEXT.test(text)) return undefined;
  // Older Claude Code prints "…limit reached|<epoch seconds>".
  const fromText = Number(/\|(\d{10})\b/.exec(text)?.[1]);
  const secs = typeof rejected?.resetsAt === "number" ? rejected.resetsAt : fromText || null;
  return { resetsAt: secs ? new Date(secs * 1000) : null };
}

/** One file edit by the agent (read from the tool call input, not from git). */
export interface AgentEdit {
  /** Relative to the worktree. */
  path: string;
  /** `Write` replaces the whole file; `Edit` swaps one snippet. */
  tool: "Edit" | "Write";
  oldText: string;
  newText: string;
}

/** Edit / Write / MultiEdit tool call → file edits (empty for every other block). */
function editsOf(block: { type: string; name?: string; input?: Record<string, unknown> }, cwd: string): AgentEdit[] {
  if (block.type !== "tool_use") return [];
  const i = block.input ?? {};
  const rel = (v: unknown) => (typeof v === "string" ? path.relative(cwd, v) || v : "");
  const s = (v: unknown) => (typeof v === "string" ? v : "");
  if (block.name === "Write") return [{ path: rel(i.file_path), tool: "Write", oldText: "", newText: s(i.content) }];
  if (block.name === "Edit") return [{ path: rel(i.file_path), tool: "Edit", oldText: s(i.old_string), newText: s(i.new_string) }];
  if (block.name === "MultiEdit" && Array.isArray(i.edits))
    return (i.edits as Record<string, unknown>[]).map((e) => ({ path: rel(i.file_path), tool: "Edit" as const, oldText: s(e.old_string), newText: s(e.new_string) }));
  return [];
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
  /** Every Edit / Write the agent makes — the panel shows these live ("which file, how many lines"). */
  onEdit?: (e: AgentEdit) => void;
  /** Panel choices (model alias / effort). Unknown values are ignored → Claude Code's own default. */
  model?: string | null;
  effort?: string | null;
  /** Aborted by the Stop button. */
  signal?: AbortSignal;
}): Promise<AgentResult> {
  const model = pick(opts.model, MODELS) ?? MODEL;
  const effort = pick(opts.effort, EFFORTS);
  const args = [
    "-p",
    "--output-format", "stream-json",
    "--verbose",
    "--permission-mode", "acceptEdits",
    "--allowedTools", ALLOWED.join(","),
    "--disallowedTools", DENIED.join(","),
    "--append-system-prompt", opts.system,
    ...(opts.resume ? ["--resume", opts.sessionId] : ["--session-id", opts.sessionId]),
    ...(model ? ["--model", model] : []),
    ...(effort ? ["--effort", effort] : []),
  ];
  const startedAt = Date.now();
  let costUsd: number | undefined;
  let result: AgentResult = { text: "", ok: false, ms: 0 };
  let rejected: RateLimitInfo | null = null;
  let seenModel: string | null = null;
  const code = await spawnClaude(args, opts.cwd, opts.prompt, (line) => {
    let ev: { type?: string; subtype?: string; model?: unknown; message?: { content?: unknown[] }; result?: string; is_error?: boolean; total_cost_usd?: unknown; rate_limit_info?: RateLimitInfo; permission_denials?: { tool_name?: string; tool_input?: { command?: unknown } }[] };
    try {
      ev = JSON.parse(line);
    } catch {
      return;
    }
    if (ev.type === "system" && ev.subtype === "init" && typeof ev.model === "string") seenModel = ev.model;
    if (ev.type === "assistant") {
      for (const b of (ev.message?.content ?? []) as Parameters<typeof describe>[0][]) {
        const d = describe(b, opts.cwd);
        if (d) opts.onProgress(d);
        for (const e of editsOf(b, opts.cwd)) if (e.path && !e.path.startsWith("..")) opts.onEdit?.(e);
      }
    } else if (ev.type === "result") {
      result = { text: ev.result ?? "", ok: !ev.is_error, ms: 0 };
      const blocked = (ev.permission_denials ?? []).filter((x) => x.tool_name === "Bash" && typeof x.tool_input?.command === "string").map((x) => String(x.tool_input!.command).slice(0, 300));
      if (blocked.length) result.blocked = [...new Set(blocked)];
      if (typeof ev.total_cost_usd === "number") costUsd = ev.total_cost_usd;
    } else if (ev.type === "rate_limit_event" && ev.rate_limit_info) {
      void saveUsage(ev.rate_limit_info);
      if (ev.rate_limit_info.status === "rejected") rejected = ev.rate_limit_info;
    }
  }, opts.signal);
  if (code !== 0 && result.ok) result.ok = false;
  result.model = seenModel;
  result.ms = Date.now() - startedAt;
  if (costUsd !== undefined) result.costUsd = costUsd;
  if (opts.signal?.aborted) {
    result.stopped = true;
    return result;
  }
  result.limit = limitFrom(rejected, result.text, result.ok);
  return result;
}

/**
 * Ek prashna, JSON uttar. Default: tools nahit, swast model (project olkhne, shikne).
 * `read: true` — repo vachayla Read / Glob / Grep ani agent cha model (juna repo jodtana config).
 */
/** Filled by `askJson` when it returns null: was it the usage limit, and when Claude said it resets (never guessed). */
export interface AskFailure {
  limit?: boolean;
  resetsAt?: Date | null;
}

export async function askJson<T>(prompt: string, schema: object, cwd: string, opts: { read?: boolean; meta?: { costUsd?: number }; failure?: AskFailure } = {}): Promise<T | null> {
  const model = opts.read ? MODEL : process.env.CEO_ROUTER_MODEL || "haiku";
  const tools = opts.read ? ["--allowedTools", "Read,Glob,Grep", "--disallowedTools", "Bash,Edit,Write"] : ["--tools", ""];
  const args = ["-p", "--output-format", "json", ...(model ? ["--model", model] : []), ...tools, "--json-schema", JSON.stringify(schema)];
  let out = "";
  const code = await spawnClaude(args, cwd, prompt, (l) => (out += l));
  if (code !== 0) {
    // Same text signal as the agent run (`limitFrom`) — unverified against a real limit hit.
    if (opts.failure && LIMIT_TEXT.test(out)) {
      opts.failure.limit = true;
      const epoch = Number(/\|(\d{10})\b/.exec(out)?.[1]);
      opts.failure.resetsAt = epoch ? new Date(epoch * 1000) : null;
    }
    return null;
  }
  try {
    const j = JSON.parse(out);
    // Cost only if Claude reported it (field `total_cost_usd` — unverified until a real run logs it).
    if (opts.meta && typeof j.total_cost_usd === "number") opts.meta.costUsd = j.total_cost_usd;
    return (j.structured_output ?? JSON.parse(j.result)) as T;
  } catch {
    return null;
  }
}
