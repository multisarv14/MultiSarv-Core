/**
 * DEV-000173: Sarvi checks its own work against the ticket before it says "done", and asks the CEO before risky steps.
 *
 *  - `selfReview`: a second, read-only Claude pass re-reads the ticket and the diff and marks each requirement
 *    done / not done / not tested, with evidence. A build or check pass alone never makes a requirement "done".
 *  - Risky steps (deleting data or files, data migration, auth / roles, a paid service, secrets, a store release):
 *    the agent is told to stop and write `CEO_YES_NEEDED: <question>`; the review also flags them from the diff.
 *    The task then waits as `waitingYou` (ticket: Hold - Waiting for You) until the CEO answers; the answer is recorded
 *    on the task and the next job resumes the same session (DEV-000260).
 */
import { askJson } from "./claude.ts";
import { reviewDiff } from "./git.ts";
import type { Project } from "./projects.ts";

export type ReqStatus = "done" | "notDone" | "notTested";
export interface ReqItem {
  requirement: string;
  status: ReqStatus;
  evidence: string;
}
export interface SelfReview {
  items: ReqItem[];
  /** Risky steps found in the change (empty = none). */
  risky: string[];
}
export interface YesRecord {
  question: string;
  answer: string;
  /** ISO time the CEO answered. */
  at: string;
}

const MARK = /^\s*CEO_YES_NEEDED:\s*(.+)$/m;

/** The question when the agent stopped to ask the CEO, else null. */
export const askedYes = (text: string): string | null => MARK.exec(text)?.[1]?.trim().slice(0, 600) ?? null;

/** DEV-000260: the agent's reply at the question, without the question line — what it had done so far. `null` = nothing else said. */
export const workSoFar = (text: string): string | null => text.replace(/^\s*CEO_YES_NEEDED:.*$/gm, "").trim().slice(0, 1500) || null;

/** Prompt rule for every agent run. */
export const RISKY_RULE =
  "- RISKY STEPS need the CEO's yes first: deleting data or files, data migration or backfill, changing auth / roles / claims, adding a paid service or paid API, touching secrets / keys / env values, a store release, sending an email, SMS, WhatsApp or push message to real people, changing billing, IAM or who can see something (making a repo, file or page public), or paying for anything. Do NOT do such a step. Stop, make no further changes for it, and end your reply with one line: CEO_YES_NEEDED: <one clear yes/no question naming the exact step>. Use the same line, as a yes/no question, when you cannot go on without the CEO's decision (two very different ways and the ticket does not say which). Your work so far is kept and you continue in this same session after the answer. Do not ask for anything else this way.";

/** Does the CEO's reply say yes? (English / Hindi / Marathi, Roman or Devanagari.) */
export function isYes(text: string): boolean {
  const t = text.trim().toLowerCase();
  if (/^(no|nahi|nako|नाही|नको|नहीं|नही|na)(?![\p{L}\p{M}\p{N}_])/iu.test(t)) return false;
  return /^(yes|y|yep|ok|okay|approved?|go ahead|proceed|ho|hoy|ha|haan|haa|हो|होय|हां|हाँ|हा)(?![\p{L}\p{M}\p{N}_])/iu.test(t);
}

/** Re-read the ticket and the change; list every requirement with its state. null = the review could not run. */
export async function selfReview(p: Project, dir: string, ticket: string, instruction: string, summary: string): Promise<SelfReview | null> {
  try {
    const diff = (await reviewDiff(p, dir)).slice(0, 60_000);
    const r = await askJson<SelfReview>(
      [
        "You are a strict reviewer. A coding agent says it finished a ticket. Check the change against the ticket, requirement by requirement.",
        "1. Split the ticket (and its acceptance criteria / DONE WHEN, if any) into separate requirements. Never merge two into one. If the latest instruction below adds or changes points, include them too.",
        "2. For each, status: 'done' = you can point to the code or file in the diff that does it; 'notDone' = missing or only partly done; 'notTested' = code exists but nothing in this run proved it works (no test, no real run, UI not opened, needs live data or a device). A build or typecheck pass alone is NOT proof: use 'notTested' then.",
        "3. evidence: one short sentence with file names (no long quotes).",
        "4. risky: list every step in the diff, or that the change needs, that is deleting data or files, a data migration or backfill, a change of auth / roles / claims, a new paid service or API, a touch of secrets / keys / env values, a store release, a message sent to real people, a change of billing, IAM or visibility, or a payment. Plain code edits are not risky. Empty list when none.",
        `\n# Ticket\n${ticket.slice(0, 12_000)}`,
        instruction && instruction !== ticket ? `\n# Latest instruction\n${instruction.slice(0, 4000)}` : "",
        `\n# What the agent said it did\n${summary.slice(0, 4000)}`,
        `\n# Diff\n${diff}`,
      ]
        .filter(Boolean)
        .join("\n"),
      {
        type: "object",
        properties: {
          items: {
            type: "array",
            items: {
              type: "object",
              properties: { requirement: { type: "string" }, status: { type: "string", enum: ["done", "notDone", "notTested"] }, evidence: { type: "string" } },
              required: ["requirement", "status", "evidence"],
            },
          },
          risky: { type: "array", items: { type: "string" } },
        },
        required: ["items", "risky"],
      },
      dir,
      { read: true },
    );
    if (!r || !Array.isArray(r.items) || !r.items.length) return null;
    return {
      items: r.items.slice(0, 30).map((i) => ({ requirement: String(i.requirement).slice(0, 300), status: i.status, evidence: String(i.evidence ?? "").slice(0, 300) })),
      risky: (Array.isArray(r.risky) ? r.risky : []).filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim().slice(0, 300)).slice(0, 8),
    };
  } catch {
    return null;
  }
}

const MARKS: Record<ReqStatus, string> = { done: "✅ Done", notDone: "❌ Not done", notTested: "⚠ Not tested" };

/** Plain-text checklist for the Sarvi chat / ticket comment. */
export function formatChecklist(r: SelfReview | null): string {
  if (!r) return "📋 Requirement checklist: the self-review could not run, so NOTHING is confirmed against the ticket. Check every point yourself.";
  const count = (s: ReqStatus) => r.items.filter((i) => i.status === s).length;
  return [
    `📋 Requirement checklist: ${count("done")} done · ${count("notDone")} not done · ${count("notTested")} not tested.`,
    ...r.items.map((i) => `${MARKS[i.status]} — ${i.requirement}${i.evidence ? ` (${i.evidence})` : ""}`),
    count("notTested") ? "Not tested means the code is there but no real run proved it: please check those in the preview." : "",
  ]
    .filter(Boolean)
    .join("\n");
}
