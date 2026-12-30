/**
 * DEV-000259: plain live status. While Sarvi works the CEO sees a short checklist of everyday steps
 * ("Reading the code", "Changing the Sarvi page", "Running the tests") with done / in progress / not started,
 * in place of the raw tool lines. The list stays on the task after the run, so the CEO can see what happened.
 */
import path from "node:path";

export type StepState = "done" | "doing" | "todo" | "failed";
export interface Step {
  text: string;
  state: StepState;
}

/** A step taken from one block of Claude's stream. `own` = Sarvi wrote it itself (a `STEP:` line). */
export interface StepHint {
  text: string;
  own: boolean;
}

export const MAX_STEPS = 12;
const READING = "Reading the code";

/** Words in file names that read better in plain words (this repo calls the CEO agent "Sarvi"). */
const WORDS: Record<string, string> = { ceo: "Sarvi", i18n: "translations", api: "server link" };

/** `src/pages/master/CeoChanges.tsx` → "the Sarvi changes page"; a few folders get a fixed name. */
export function areaOf(file: string): string {
  const f = file.replace(/\\/g, "/");
  if (/\.rules$/.test(f) || /firestore\.indexes\.json$/.test(f)) return "the database rules";
  if (/(^|\/)(test|tests|__tests__)\/|\.test\.|_test\.dart$/.test(f)) return "the tests";
  if (/(^|\/)i18n\//.test(f)) return "the translations";
  if (/^ceo-runner\//.test(f)) return "the Sarvi runner";
  if (/^mobile\//.test(f)) return "the mobile app";
  if (/^(functions|core\/functions)\//.test(f)) return "the server code";
  if (/(^|\/)package(-lock)?\.json$/.test(f)) return "the packages";
  if (/\.(md|txt)$/.test(f)) return "the notes";
  const base = path.basename(f).replace(/\.[^.]+$/, "");
  const words = base
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[\s_\-.]+/)
    .filter(Boolean)
    .map((w) => WORDS[w.toLowerCase()] ?? w.toLowerCase());
  if (!words.length || base === "index") return "the code";
  const name = words.join(" ");
  if (/(^|\/)pages\//.test(f)) return `the ${name} page`;
  if (/(^|\/)components\//.test(f)) return `the ${name} part`;
  return `the ${name} code`;
}

/** A shell command → a plain step, or `null` when it says nothing to the CEO (`ls`, `cat`…). */
export function commandStep(cmd: string): string | null {
  const c = cmd.trim();
  if (/\bgit\s+(push|commit)\b/.test(c)) return "Saving the work";
  if (/\b(npm|pnpm|yarn)\s+(run\s+)?test\b|\bnode\s+--test\b|\bvitest\b|\bjest\b|\bflutter\s+test\b|\bdart\s+test\b/.test(c)) return "Running the tests";
  if (/\btsc\b|\bvite\s+build\b|\b(npm|pnpm|yarn)\s+run\s+(build|lint|check|typecheck)|\beslint\b|\bflutter\s+(analyze|build)\b|\bdart\s+analyze\b/.test(c)) return "Checking the build";
  if (/\b(npm|pnpm|yarn)\s+(install|ci|i)\b|\bflutter\s+pub\s+get\b/.test(c)) return "Getting the packages";
  if (/\bgit\s+(grep|log|diff|show|status)\b|\b(rg|grep|find|ls|cat|head|tail|sed\s+-n)\b/.test(c)) return READING;
  return null;
}

/** One block of Claude's stream (`assistant` message) → a step hint, or `null`. */
export function stepOf(block: { type: string; name?: string; input?: Record<string, unknown>; text?: string }, cwd: string): StepHint | null {
  if (block.type === "text") {
    // Sarvi's own steps: the last `STEP: …` line of the text wins.
    const own = [...(block.text ?? "").matchAll(/^\s*\**STEP:\**\s*(.+?)\s*$/gim)].pop()?.[1];
    return own ? { text: plain(own), own: true } : null;
  }
  if (block.type !== "tool_use") return null;
  const i = block.input ?? {};
  switch (block.name) {
    case "Edit":
    case "Write":
    case "MultiEdit":
    case "NotebookEdit": {
      const file = typeof i.file_path === "string" ? path.relative(cwd, i.file_path) || i.file_path : "";
      return { text: `Changing ${areaOf(file)}`, own: false };
    }
    case "Read":
    case "Grep":
    case "Glob":
      return { text: READING, own: false };
    case "Bash": {
      const s = commandStep(String(i.command ?? ""));
      return s ? { text: s, own: false } : null;
    }
    case "WebFetch":
    case "WebSearch":
      return { text: "Looking it up on the web", own: false };
    default:
      return null;
  }
}

/** A step line: one line, no markdown, at most 80 characters. */
const plain = (s: string) => s.replace(/[`*_#>]/g, "").replace(/\s+/g, " ").trim().slice(0, 80);

/**
 * The checklist of one round of work. Pure (no Firestore) so it can be tested; `Ctx` saves `list` to the task.
 * Rules: a repeat of the step in progress is ignored; a step seen before moves to the end again; "Reading the code"
 * comes back only while nothing else is in progress; planned steps (`todo`) stay at the end until they start.
 * Once Sarvi writes its own `STEP:` lines, "Reading the code" / "Changing …" guessed from tools stop (its own words
 * are better); tests, build and saving still show.
 */
export class StepList {
  list: Step[] = [];
  private own = false;

  constructor(list: Step[] = []) {
    this.list = list.map((s) => ({ ...s }));
  }

  /** Planned steps, shown as "not started" at the end. Already listed ones are kept as they are. */
  plan(texts: string[]) {
    for (const text of texts) if (!this.list.some((s) => s.text === text)) this.list.push({ text, state: "todo" });
    this.trim();
  }

  /** Mark `text` as the step in progress (the one before it becomes done). Returns false when nothing changed. */
  start(text: string, opts: { own?: boolean; runner?: boolean } = {}): boolean {
    if (opts.own) this.own = true;
    else if (this.own && !opts.runner && (text === READING || text.startsWith("Changing "))) return false;
    const now = this.list.find((s) => s.state === "doing");
    if (now?.text === text) return false;
    if (text === READING && now && this.list.some((s) => s.text === READING)) return false;
    if (now) now.state = "done";
    const old = this.list.findIndex((s) => s.text === text);
    if (old >= 0) this.list.splice(old, 1);
    const firstTodo = this.list.findIndex((s) => s.state === "todo");
    this.list.splice(firstTodo < 0 ? this.list.length : firstTodo, 0, { text, state: "doing" });
    this.trim();
    return true;
  }

  /** End of the run. Success: every step done, unstarted plans removed. Failure: the step in progress is marked failed. */
  finish(failed: boolean) {
    if (failed) {
      const now = this.list.find((s) => s.state === "doing");
      if (now) now.state = "failed";
      return;
    }
    this.list = this.list.filter((s) => s.state !== "todo").map((s) => ({ ...s, state: "done" as const }));
  }

  /** Keep at most MAX_STEPS: drop the oldest finished steps (never the first one, never one not finished). */
  private trim() {
    while (this.list.length > MAX_STEPS) {
      const i = this.list.findIndex((s, n) => n > 0 && s.state === "done");
      if (i < 0) break;
      this.list.splice(i, 1);
    }
  }
}
