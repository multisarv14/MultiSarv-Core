/**
 * DEV-000239: one Claude Code headless (`claude -p`) answer for Sarvi chat — the same program and the same saved
 * credential (`CEO_CLAUDE_API_KEY`) as the Sarvi page's cloud runner (ceo-runner/src/claude.ts, auth.ts).
 * It gets NO tools (`--tools ""`, no MCP, no settings files): it can only write text, so a chat message cannot
 * create a ticket or change code.
 */
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import path from "node:path";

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
  };
  const args = [
    "-p",
    "--output-format", "json",
    "--model", opts.model,
    "--effort", "low",
    "--tools", "",
    "--strict-mcp-config",
    "--disable-slash-commands",
    "--setting-sources", "",
    "--no-session-persistence",
    "--system-prompt", opts.system.replaceAll("@", "\uFF20"),
  ];
  const timeoutMs = opts.timeoutMs ?? 90_000;
  // Claude Code reads the file behind `@/some/path` in a prompt even with no tools (`/proc/self/environ` holds the
  // token). Chat and ticket text is other people's text: no `@` reaches the program; the reply gets it back.
  const prompt = opts.prompt.replaceAll("@", AT);

  const { code, out, err } = await new Promise<{ code: number; out: string; err: string }>((resolve, reject) => {
    const p = spawn(binary(), args, { cwd: tmpdir(), env, timeout: timeoutMs, killSignal: "SIGKILL" });
    let out = "";
    let err = "";
    p.stdout.on("data", (c: Buffer) => (out += c.toString()));
    p.stderr.on("data", (c: Buffer) => (err = (err + c.toString()).slice(-2000)));
    p.on("error", (e) => reject(new Error(`Claude Code did not start: ${redact(e.message)}`)));
    p.on("close", (c, signal) => resolve({ code: c ?? 1, out, err: signal ? `stopped by ${signal} (time limit ${timeoutMs / 1000}s or out of memory) ${err}` : err }));
    // The program may exit before it read everything — its exit code and output say why.
    p.stdin.on("error", () => {});
    p.stdin.end(prompt);
  });
  // The token is never printed: not in the reply, not in an error.
  const hide = (text: string) => redact(text.replaceAll(opts.key.key, "sk-ant-***"));
  try {
    return hide(answerOf(code, out, err)).replaceAll(AT, "@");
  } catch (e) {
    throw new Error(hide((e as Error).message));
  }
}

/** Full-width "at" sign — reads the same, is not a file mention. */
const AT = "\uFF20";

/** The text of `--output-format json`; throws with Claude's own error message. */
export function answerOf(code: number, out: string, err: string): string {
  let result: { result?: unknown; is_error?: boolean; subtype?: string } | null = null;
  try {
    result = JSON.parse(out);
  } catch {
    /* not JSON — the raw output is the message */
  }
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
