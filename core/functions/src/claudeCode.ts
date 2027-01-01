/**
 * DEV-000239: one Claude Code headless (`claude -p`) answer for Sarvi chat — the same program and the same saved
 * credential (`CEO_CLAUDE_API_KEY`) as the Sarvi page's cloud runner (ceo-runner/src/claude.ts, auth.ts).
 * It gets NO tools (`--tools ""`, no MCP, no settings files): it can only write text, so a chat message cannot
 * create a ticket or change code.
 * DEV-000265: with `workspace` (Master only, sarviEyes.ts) it may LOOK — Read, Grep and Glob in that folder, plus WebSearch, nothing
 * else (`eyesArgs`): no shell, no edit or write, no web, no agents, no MCP; file tools confined to the folder.
 */
import { spawn } from "node:child_process";
import { realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { maskText } from "./eyesMask.js";

/** The native program the `@anthropic-ai/claude-code` install puts in place (the name is `.exe` on Linux too). */
const binary = () => path.join(path.dirname(createRequire(import.meta.url).resolve("@anthropic-ai/claude-code/package.json")), "bin", "claude.exe");

/** For logs and errors: no Claude key / token ever leaves this process as text. */
export const redact = (text: string) => text.replace(/sk-ant-[A-Za-z0-9_-]+/g, "sk-ant-***");

export async function askClaudeCode(opts: {
  key: { key: string; subscription: boolean };
  model: string;
  system: string;
  /** Sent on stdin (no size limit, unlike an argument). */
  prompt: string;
  timeoutMs?: number;
  /** Tests only: a local stand-in for the Claude API. */
  baseUrl?: string;
  /**
   * DEV-000264: what the user attached (pictures, PDFs, file text), sent after the prompt in the same message. With
   * any block the message goes as `--input-format stream-json`, the only way Claude Code takes a picture with no tools.
   */
  blocks?: Block[];
  /** DEV-000265: the read-only folder Sarvi may look in (Read / Grep / Glob only). None = no tools at all. */
  workspace?: string;
  /** DEV-000265 (browser): sites the user named in their latest message; WebFetch may open pages on these only. */
  webDomains?: string[];
  /** DEV-000265: the reply so far, while Claude writes it (word by word, as in Claude). Credentials are hidden. */
  onPartial?: (text: string) => void;
  /**
   * DEV-000265 (gap 1): Sarvi's own browser (click, type, pick, scroll) on these sites only; `submitHost` = the site
   * where the owner just said yes to sending a form. Only with a workspace.
   */
  browserTools?: { sites: string[]; submitHost?: string };
}): Promise<string> {
  const home = path.join(tmpdir(), "sarvi-claude");
  // Only what Claude Code needs — nothing else of the function's environment reaches it.
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    HOME: home,
    CLAUDE_CONFIG_DIR: path.join(home, ".claude"),
    DISABLE_AUTOUPDATER: "1",
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    ...(opts.baseUrl ? { ANTHROPIC_BASE_URL: opts.baseUrl } : {}),
    ...(opts.key.subscription ? { CLAUDE_CODE_OAUTH_TOKEN: opts.key.key } : { ANTHROPIC_API_KEY: opts.key.key }),
    ...(opts.workspace ? EYES_ENV : {}),
  };
  const blocks = opts.blocks ?? [];
  const args = [
    "-p",
    ...(blocks.length ? ["--input-format", "stream-json"] : []),
    ...(blocks.length || opts.onPartial ? ["--output-format", "stream-json", "--verbose"] : ["--output-format", "json"]),
    ...(opts.onPartial ? ["--include-partial-messages"] : []),
    "--model", opts.model,
    "--effort", opts.workspace ? "medium" : "low",
    ...(opts.workspace ? eyesArgs(home, opts.workspace, opts.webDomains ?? [], !!opts.browserTools?.sites.length) : ["--tools", ""]),
    ...(opts.workspace && opts.browserTools?.sites.length ? ["--mcp-config", browserMcpConfig(opts.browserTools.sites, opts.browserTools.submitHost)] : []),
    "--strict-mcp-config",
    "--disable-slash-commands",
    "--setting-sources", "",
    "--no-session-persistence",
    "--system-prompt", opts.system.replaceAll("@", "\uFF20"),
  ];
  const timeoutMs = opts.timeoutMs ?? (opts.workspace ? EYES_TIMEOUT_MS : 90_000);
  // Claude Code reads the file behind `@/some/path` in a prompt even with no tools (`/proc/self/environ` holds the
  // token). Chat and ticket text is other people's text: no `@` reaches the program; the reply gets it back.
  const prompt = blocks.length ? userLine(opts.prompt, blocks) : opts.prompt.replaceAll("@", AT);

  // The token is never printed: not in the reply, not in an error.
  const hide = (text: string) => {
    const t = redact(text.replaceAll(opts.key.key, "sk-ant-***"));
    // DEV-000265: what Sarvi read cannot carry a credential into the reply.
    return opts.workspace ? maskText(t) : t;
  };
  // DEV-000265: the reply so far, from `--include-partial-messages` lines.
  let partial = "";
  let rest = "";
  const feed = (chunk: string) => {
    if (!opts.onPartial) return;
    const lines = (rest + chunk).split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) {
      const next = partialOf(partial, line);
      if (next !== null && next !== partial) {
        partial = next;
        try {
          opts.onPartial(hide(partial).replaceAll(AT, "@"));
        } catch {
          /* showing the draft never stops the reply */
        }
      }
    }
  };
  const { code, out, err } = await new Promise<{ code: number; out: string; err: string }>((resolve, reject) => {
    const p = spawn(binary(), args, { cwd: opts.workspace ?? tmpdir(), env, timeout: timeoutMs, killSignal: "SIGKILL" });
    let out = "";
    let err = "";
    p.stdout.on("data", (c: Buffer) => {
      const text = c.toString();
      out += text;
      feed(text);
    });
    p.stderr.on("data", (c: Buffer) => (err = (err + c.toString()).slice(-2000)));
    p.on("error", (e) => reject(new Error(`Claude Code did not start: ${redact(e.message)}`)));
    p.on("close", (c, signal) => resolve({ code: c ?? 1, out, err: signal ? `stopped by ${signal} (time limit ${timeoutMs / 1000}s or out of memory) ${err}` : err }));
    // The program may exit before it read everything — its exit code and output say why.
    p.stdin.on("error", () => {});
    p.stdin.end(prompt);
  });
  try {
    return hide(answerOf(code, out, err)).replaceAll(AT, "@");
  } catch (e) {
    throw new Error(hide((e as Error).message));
  }
}

/** DEV-000265: how long a run that may look in the workspace can take (the callable allows 300 s). */
export const EYES_TIMEOUT_MS = 200_000;
/** DEV-000265: the only tools of a run with a workspace. WebSearch (Anthropic's own search) lets Sarvi read current
 * web results, as Claude does; WebFetch stays denied, so no page or address of Sarvi's choosing is ever opened. */
export const EYES_TOOLS = ["Read", "Grep", "Glob", "WebSearch"] as const;
/** Every other tool is named as denied too, in case a new version adds one to the default set. */
const DENIED_TOOLS = ["Bash", "BashOutput", "KillShell", "Edit", "MultiEdit", "Write", "NotebookEdit", "WebFetch", "Task", "Agent", "TodoWrite", "ExitPlanMode", "SlashCommand", "Skill", "PowerShell"];
/** DEV-000265: no CLAUDE.md of a copied repo becomes instructions, no memory, no file mentions, no git notes. */
const EYES_ENV = {
  CLAUDE_CODE_DISABLE_CLAUDE_MDS: "1",
  CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
  CLAUDE_CODE_DISABLE_FILE_MENTIONS: "1",
  CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS: "1",
  CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: "1",
  CLAUDE_CODE_MAX_TURNS: "30",
};

/**
 * Folders a look must never reach, as absolute-path permission rules (`//` = from the file system root). A folder that
 * holds the workspace itself is never denied (on the server the function's source folder can be a parent of /tmp's
 * neighbours, or even `/`): denying it would deny every read, which is what happened on 31 Dec 2026.
 */
export function eyesDeny(home: string, workspace: string): string[] {
  const src = path.dirname(fileURLToPath(import.meta.url));
  const dirs = ["/proc", "/etc", "/sys", "/dev", "/root", home, path.dirname(src), path.join(tmpdir(), "sarvi-eyes", "git"), path.join(tmpdir(), "sarvi-eyes", "git-home")];
  // The workspace by its own path and by its real one (on the server /tmp may be a link into another folder).
  const real = (p: string) => {
    try {
      return realpathSync(p);
    } catch {
      return path.resolve(p);
    }
  };
  const ws = [path.resolve(workspace), real(workspace)];
  const holdsWorkspace = (d: string) => {
    const rs = [path.resolve(d), real(d)];
    return rs.some((r) => r === "/" || ws.some((w) => w === r || w.startsWith(`${r}/`)));
  };
  return [...new Set(dirs.map((d) => d.replace(/\/$/, "")))].filter((d) => d && !holdsWorkspace(d)).map((d) => `Read(/${d}/**)`);
}

/**
 * DEV-000265: the flags of a look-only run. `--tools` offers only Read / Grep / Glob / WebSearch; `--allowedTools` lets them run
 * without a prompt; `dontAsk` refuses anything else; `--restricted` confines the file tools to the working directory
 * (symlinks out of it included) and ignores settings files; the deny rules (`--settings`) also refuse the system,
 * home, function source and git folders by path.
 */
export function eyesArgs(home: string, workspace: string, webDomains: string[] = [], browserTools = false): string[] {
  // DEV-000265 (browser): WebFetch only for the sites the user named, by permission rule; any other page is refused.
  // DEV-000265 (gap 1): and Sarvi's own browser tools, which check the sites again themselves.
  const web = [...webDomains.map((d) => `WebFetch(domain:${d})`), ...(browserTools ? [BROWSER_MCP] : [])];
  const tools = [...EYES_TOOLS, ...(web.length ? ["WebFetch"] : [])];
  const denied = web.length ? DENIED_TOOLS.filter((t) => t !== "WebFetch") : DENIED_TOOLS;
  const settings = { permissions: { allow: [...EYES_TOOLS, ...web], deny: eyesDeny(home, workspace), defaultMode: "dontAsk" } };
  return [
    "--tools", tools.join(","),
    "--allowedTools", [...EYES_TOOLS, ...web].join(","),
    "--disallowedTools", denied.join(","),
    "--permission-mode", "dontAsk",
    "--restricted",
    "--settings", JSON.stringify(settings),
  ];
}

/** DEV-000265 (gap 1): the permission rule for every tool of Sarvi's browser server. */
export const BROWSER_MCP = "mcp__sarvi-browser";

/** DEV-000265 (gap 1): the MCP config that starts Sarvi's browser server (this package's `sarviBrowserMcp.js`). */
export function browserMcpConfig(sites: string[], submitHost?: string): string {
  const script = fileURLToPath(new URL("./sarviBrowserMcp.js", import.meta.url));
  const env: Record<string, string> = { SARVI_SITES: sites.join(","), ...(submitHost && { SARVI_SUBMIT_HOST: submitHost }) };
  return JSON.stringify({ mcpServers: { "sarvi-browser": { type: "stdio", command: process.execPath, args: [script], env } } });
}

/**
 * DEV-000265 (browser): the public sites a message names ("check https://multisarv.com/about", "realtyconnect.web.app
 * var bagh"), at most 5, lower case. Local, private and bare-IP addresses are never included.
 */
export function namedSites(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/(?:https?:\/\/)?((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24})(?![a-z0-9-])/gi)) {
    const host = m[1].toLowerCase().replace(/^www\./, "");
    if (/^(localhost|.*\.local|.*\.internal|metadata\.google\.internal)$/.test(host)) continue;
    // File names a message may mention (ceo.ts, users.json) are not sites.
    if (!m[0].startsWith("http") && /\.(ts|tsx|js|json|md|dart|yaml|yml|txt|png|jpg|pdf|apk|py|sh|css|html)$/.test(host)) continue;
    if (!out.includes(host)) out.push(host);
    if (out.length >= 5) break;
  }
  return out;
}

/** Full-width "at" sign — reads the same, is not a file mention. */
const AT = "\uFF20";

/** DEV-000264: one part of the user's message after the prompt text. */
export type Block =
  | { type: "text"; text: string }
  | { type: "image"; mediaType: "image/png" | "image/jpeg" | "image/gif" | "image/webp"; data: string }
  | { type: "document"; data: string; title: string };

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * DEV-000264: the `stream-json` line of one user message. Claude Code reads the file behind `@path` in these text
 * blocks too (checked with the real program), so every text and title loses its `@` here, the one place a message is
 * built. Pictures and PDFs go as base64 only (no `@` can be in it).
 */
export function userLine(prompt: string, blocks: Block[]): string {
  const safe = (t: string) => t.replaceAll("@", AT);
  const content = [
    { type: "text", text: safe(prompt) },
    ...blocks.map((b) => {
      if (b.type === "text") return { type: "text", text: safe(b.text) };
      if (!BASE64.test(b.data)) throw new Error("attachment is not base64");
      if (b.type === "image") {
        if (!IMAGE_TYPES.includes(b.mediaType)) throw new Error("attachment type not allowed");
        return { type: "image", source: { type: "base64", media_type: b.mediaType, data: b.data } };
      }
      return { type: "document", source: { type: "base64", media_type: "application/pdf", data: b.data }, title: safe(b.title).slice(0, 200) };
    }),
  ];
  return `${JSON.stringify({ type: "user", message: { role: "user", content } })}\n`;
}

/**
 * DEV-000265: one `stream-json` line with partial messages → the reply text so far (null = the line changes nothing).
 * A new assistant message (after Claude looked at files) starts the text again, so only the answer being written shows.
 */
export function partialOf(sofar: string, line: string): string | null {
  if (!line.startsWith("{")) return null;
  try {
    const x = JSON.parse(line) as { type?: string; event?: { type?: string; delta?: { type?: string; text?: string } } };
    if (x.type !== "stream_event" || !x.event) return null;
    if (x.event.type === "message_start") return "";
    if (x.event.type === "content_block_delta" && x.event.delta?.type === "text_delta" && typeof x.event.delta.text === "string") return sofar + x.event.delta.text;
  } catch {
    /* not a whole JSON line */
  }
  return null;
}

/** The last `result` line of `--output-format stream-json` (DEV-000264); null when there is none. */
function lastResult(out: string): Record<string, unknown> | null {
  const lines = out.split("\n").filter((l) => l.startsWith("{"));
  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      const x = JSON.parse(lines[i]) as Record<string, unknown>;
      if (x?.type === "result") return x;
    } catch {
      /* not a whole line */
    }
  }
  return null;
}

/** The text of `--output-format json` (or of stream-json's `result` line); throws with Claude's own error message. */
export function answerOf(code: number, out: string, err: string): string {
  let result: { result?: unknown; is_error?: boolean; subtype?: string } | null = null;
  try {
    result = JSON.parse(out);
  } catch {
    /* not one JSON value — stream-json lines, or the raw output is the message */
  }
  if (!result || (typeof (result as { type?: unknown }).type === "string" && (result as { type?: unknown }).type !== "result")) result = lastResult(out) ?? result;
  const text = typeof result?.result === "string" ? result.result.trim() : "";
  if (code === 0 && !result?.is_error && text) return text;
  const why = text || result?.subtype || err.trim() || out.trim() || "no output";
  throw new Error(redact(`Claude Code exit ${code}: ${why}`).slice(0, 600));
}

/** `REMEMBER: …` / `FORGET: <id>` lines the model adds for the owner's "remember this" / "forget this". */
export function splitRules(reply: string): { text: string; remember: string[]; forget: string[] } {
  const remember: string[] = [];
  const forget: string[] = [];
  const text = reply
    .replace(/^[ \t]*(REMEMBER|FORGET):[ \t]*(.+)$/gm, (_line, word: string, value: string) => {
      (word === "REMEMBER" ? remember : forget).push(value.trim());
      return "";
    })
    .trim();
  return { text, remember, forget };
}
