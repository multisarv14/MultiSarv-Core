/**
 * DEV-000239: the changes Sarvi chat may make for the owner (comment, assign, status) — the pure rules.
 * Claude has no tools: it only writes an `ACTION: {…}` line. The server asks the owner in its own words and runs the
 * change only when the very next message is a clear yes (sarviChat.ts). No ticket creation, no Sarvi / code work.
 */
export type ChatAction =
  | { type: "comment"; id: string; text: string }
  | { type: "assign"; id: string; assignee: string }
  | { type: "status"; id: string; status: string; holdReason?: string; cancel?: boolean };

export const CHAT_STATUSES = ["open", "inProcess", "uat", "readyForApproval", "approved", "live", "closed", "hold"];
const HOLD_REASONS = ["fixError", "liveFailed", "waitingYou"];
const LINE = /^[ \t]*ACTION:[ \t]*(.+)$/gm;

function actionOf(json: string): ChatAction | null {
  let x: Record<string, unknown>;
  try {
    x = JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
  const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const id = s(x?.id).toUpperCase();
  if (!/^(DEV|CLT)-\d{1,10}$/.test(id)) return null;
  if (x.type === "comment") return s(x.text) && s(x.text).length <= 1500 ? { type: "comment", id, text: s(x.text) } : null;
  if (x.type === "assign") return s(x.assignee) ? { type: "assign", id, assignee: s(x.assignee) } : null;
  if (x.type === "status" && CHAT_STATUSES.includes(s(x.status))) {
    const reason = s(x.holdReason);
    return {
      type: "status",
      id,
      status: s(x.status),
      ...(s(x.status) === "hold" && { holdReason: HOLD_REASONS.includes(reason) ? reason : "waitingYou" }),
      ...(x.cancel === true && s(x.status) === "closed" && { cancel: true }),
    };
  }
  return null;
}

/** The reply without its `ACTION:` lines, plus the first valid action (one change per yes). */
export function splitAction(reply: string): { text: string; action: ChatAction | null; found: number } {
  const lines = [...reply.matchAll(LINE)].map((m) => m[1].trim());
  return { text: reply.replace(LINE, "").trim(), action: lines.map(actionOf).find((a) => a !== null) ?? null, found: lines.length };
}

const YES = ["yes", "yes please", "yes do it", "confirm", "haan", "han", "ho", "hoy", "ho kar", "हो", "होय", "हो कर", "हां", "हाँ", "હા"];
const NO = ["no", "cancel", "nahi", "nako", "नाही", "नको", "नहीं", "ના"];
const word = (text: string) => text.trim().toLowerCase().replace(/[.!।\s]+$/u, "").replace(/\s+/g, " ");

/** Only the whole message counts — "yes, but…" or "ok" is not a yes. */
export const answerIn = (text: string): "yes" | "no" | null => (YES.includes(word(text)) ? "yes" : NO.includes(word(text)) ? "no" : null);

/**
 * Why chat must not make this change (null = allowed). Only what would start Sarvi's code work is refused; pausing,
 * reassigning away, approving and closing change no code and stay allowed.
 */
export function sarviBlock(action: ChatAction, ticket: { onSarvi: boolean; status: string; toSarvi: boolean; hasTask: boolean; queued: boolean }): string | null {
  const no = (reason: string) => `${reason} Do it on the ticket page.`;
  if (ticket.toSarvi) return no("Chat cannot give a ticket to Sarvi, because that starts code work.");
  if (!ticket.onSarvi || action.type === "assign") return null;
  if (action.type === "comment") {
    return ticket.status === "live" || ticket.status === "closed" ? null : no(`${action.id} is with Sarvi, and a comment there is an instruction that starts code work.`);
  }
  // Leaving Hold resumes Sarvi; Working with no Sarvi task (or from Open) makes Sarvi start one.
  if (ticket.status === "hold" && !action.cancel) return no(`Moving ${action.id} out of Hold resumes Sarvi's code work.`);
  if (action.status === "inProcess" && (ticket.status === "open" || !ticket.hasTask)) return no(`Moving ${action.id} to Working starts Sarvi's code work.`);
  // Stopping a run hands Sarvi the comments waiting for it.
  if (ticket.queued && (action.status === "hold" || action.cancel)) return no(`${action.id} has a comment waiting for Sarvi, which stopping now would start.`);
  return null;
}

/** What a change on a Sarvi ticket also does to Sarvi's task — said in the question before the yes. */
export function sarviEffect(action: ChatAction, plan: "none" | "stop" | "unqueue" | "busy", approved: boolean): string | null {
  if (action.type === "comment") return null;
  if (action.type === "status" && action.status === "approved") return "This approves Sarvi's work for the deploy queue; nothing is deployed by this.";
  if (action.type === "assign" || action.status === "hold" || action.cancel) {
    if (plan === "stop") return "This stops Sarvi's current run (the work so far is kept).";
    if (plan === "unqueue") return "This takes Sarvi's work out of the deploy queue (the work is kept).";
    return null;
  }
  return approved && action.status === "inProcess" ? "Sarvi's approved work stays in the deploy queue." : null;
}

/** Same words as the Tickets pages. */
const STATUS_LABEL: Record<string, string> = {
  open: "Open",
  inProcess: "Working",
  uat: "Testing",
  readyForApproval: "Review",
  approved: "Approved",
  live: "Live",
  closed: "Closed",
  hold: "Hold",
};
const HOLD_LABEL: Record<string, string> = { fixError: "Fix error", liveFailed: "Live failed", waitingYou: "Waiting for you" };
export const statusText = (t: { status?: unknown; holdReason?: unknown }) =>
  t.status === "hold" ? `Hold - ${HOLD_LABEL[String(t.holdReason)] ?? "Waiting for you"}` : (STATUS_LABEL[String(t.status)] ?? String(t.status ?? ""));
