/**
 * DEV-000171: every finished task (deployed / rejected) gets a 2-line summary on the task doc — what was done, main
 * files, outcome + reason. The next job on the same project reads the latest ones (by projectId, not the global last 30).
 * The CEO can correct the summary on the task page (`ceoTaskSummary` callable sets `summaryEdited`; Sarvi never overwrites it).
 */
import type { DocumentReference } from "firebase-admin/firestore";

import { askJson } from "./claude.ts";
import { db, now } from "./firebase.ts";
import { logError } from "./joblog.ts";
import { SECRET } from "./lessons.ts";

export type Outcome = "deployed" | "rejected";

const MAX_FILES = 6;
export const RECENT_SUMMARIES = 10;

/** Drop any line that looks like a password / key / token (same SECRET filter as lessons). */
const clean = (text: string) =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !SECRET.some((r) => r.test(l)))
    .slice(0, 2)
    .join("\n")
    .slice(0, 500);

const SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string", description: "Exactly 2 lines separated by a newline, English. Line 1: what was done and the main files. Line 2: the outcome and the reason." },
  },
  required: ["summary"],
};

/** Used when Claude is unavailable (limit, error) — so a finished task never has no summary. */
function fallback(command: string, outcome: Outcome, files: string[], reason: string | null) {
  const title = command.split("\n")[0].trim().slice(0, 160);
  const list = files.filter((f) => !SECRET.some((r) => r.test(f))).slice(0, MAX_FILES);
  return [
    `${title}${list.length ? ` — files: ${list.join(", ")}` : ""}`,
    outcome === "deployed" ? "Outcome: approved and merged." : `Outcome: rejected / discarded${reason ? ` — ${reason}` : ""}.`,
  ].join("\n");
}

/**
 * Save the summary. Never throws (a summary must not break a deploy). Skipped when the CEO already corrected one.
 * `files` = changed files when the caller knows them; otherwise Claude names the main files from the thread.
 */
export async function summarize(task: DocumentReference, outcome: Outcome, files: string[], cwd: string) {
  try {
    const snap = await task.get();
    if (snap.get("summaryEdited") === true) return;
    const command = String(snap.get("command") ?? "");
    const events = (await task.collection("events").orderBy("at", "asc").get()).docs.map((d) => d.data());
    const talk = events
      .filter((e) => (e.role === "you" || e.role === "ceo" || e.role === "system") && e.text)
      .map((e) => `${e.role === "you" ? "CEO (human)" : e.role === "ceo" ? "Agent" : "System"}: ${String(e.text).slice(0, 1200)}`)
      .join("\n\n");
    const last = events.filter((e) => e.role === "you" && e.text).at(-1)?.text;
    const reason = outcome === "rejected" && typeof last === "string" ? last.slice(0, 120) : null;

    const prompt = [
      "Write a 2-line summary of a finished coding task for the next agent's memory.",
      "Line 1: what was done, naming the main files (max 6).",
      `Line 2: outcome — the task was ${outcome === "deployed" ? "approved and merged to production" : "rejected / discarded by the human"} — and the reason if the thread shows one.`,
      "Never include passwords, keys, tokens or other secrets. No markdown. Max 2 lines, 250 characters each.",
      files.length ? `\nChanged files: ${files.slice(0, 30).join(", ")}` : "",
      `\nCommand:\n${command.slice(0, 1500)}`,
      `\nThread:\n${talk.slice(-9000)}`,
    ].join("\n");
    const r = await askJson<{ summary: string }>(prompt, SCHEMA, cwd).catch(() => null);
    const summary = clean(typeof r?.summary === "string" ? r.summary : "") || clean(fallback(command, outcome, files, reason));
    if (!summary) return;
    await task.update({ summary, summaryAt: now(), summaryBy: "sarvi" });
  } catch (e) {
    logError("summarize", e);
  }
}

export interface ProjectHistory {
  command: string;
  status: string;
  summary: string | null;
}

/** The project's latest tasks (newest first), by projectId — a quiet project still sees its old work. */
export async function projectHistory(projectId: string, excludeId?: string): Promise<ProjectHistory[]> {
  const snap = await db.collection("ceoTasks").where("projectId", "==", projectId).orderBy("createdAt", "desc").limit(RECENT_SUMMARIES + 5).get();
  return snap.docs
    .filter((d) => d.id !== excludeId && d.get("kind") !== "learn")
    .slice(0, RECENT_SUMMARIES)
    .map((d) => {
      const s = String(d.get("summary") ?? "");
      return { command: String(d.get("command") ?? ""), status: String(d.get("status") ?? ""), summary: s && !SECRET.some((r) => r.test(s)) ? s : null };
    });
}
