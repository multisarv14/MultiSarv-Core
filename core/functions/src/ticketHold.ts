/**
 * DEV-000185: Hold pauses a Sarvi ticket, it never discards the work. Pure decisions (no Firestore), so they are unit-tested.
 * Discard is a separate action: it deletes Sarvi's branch and only runs after the owner confirmed.
 */
export interface HoldTask {
  status?: string;
  pending?: unknown;
  needsRunner?: boolean;
}

const RUNNING = ["routing", "working", "deploying", "releasing"];
/** Statuses that need a new task: nothing is left to continue. */
const ENDED = ["rejected", "deployed"];
/** Statuses a `changes` action can continue on the same branch (same list as `ALLOWED.changes` in ceo.ts). */
const CONTINUABLE = ["preview", "approved", "failed", "done", "waitingYou"];
/** Statuses `reject` (Discard) is allowed from (same list as `ALLOWED.reject` in ceo.ts). */
const DISCARDABLE = ["needsProject", "preview", "approved", "failed", "waitingYou"];

const busy = (t: HoldTask) => !!t.pending || !!t.needsRunner || RUNNING.includes(String(t.status));

/**
 * What Hold (or a reassign) does to Sarvi's task. Never "reject": the branch, preview and APK stay.
 * `unqueue` (DEV-000192): an Approved task waits in the deploy queue — Hold takes it out (back to the preview step, work kept)
 * so "Deploy approved" can never merge a ticket that is on Hold.
 */
export function holdPlan(task: HoldTask | null): "none" | "stop" | "unqueue" | "busy" {
  if (!task) return "none";
  if (task.pending || task.needsRunner) return "busy";
  if (task.status === "approved") return "unqueue";
  return RUNNING.includes(String(task.status)) ? "stop" : "none";
}

/** Hold → In Process: continue the same task / branch; a new task only when the old one really ended. */
export function resumePlan(task: HoldTask | null): "new" | "continue" | "busy" | "none" {
  if (!task || ENDED.includes(String(task.status))) return "new";
  if (busy(task)) return "busy";
  return CONTINUABLE.includes(String(task.status)) ? "continue" : "none";
}

/** Discard deletes the branch: only with the owner's explicit confirmation and from a status `reject` allows. */
export function discardPlan(task: HoldTask | null, confirmed: boolean): "reject" | "needsConfirm" | "none" | "busy" {
  if (!task || !DISCARDABLE.includes(String(task.status))) return "none";
  if (busy(task)) return "busy";
  return confirmed ? "reject" : "needsConfirm";
}

/**
 * A yes / no question of Sarvi's is open (a risky step, or a blocked command). A comment is then the answer, even a short
 * "yes" / "no" / "ho" — it must reach Sarvi and never be dropped as a thank-you. (DEV-000228)
 */
export function questionOpen(task: (HoldTask & { askCeo?: unknown; blockedCommand?: unknown }) | null): boolean {
  if (!task) return false;
  // DEV-000260: `waitingYou` is the runner's mid-work question; `failed` + askCeo = tasks that asked before it existed.
  return ((task.status === "waitingYou" || task.status === "failed") && !!task.askCeo) || (task.status === "done" && !!task.blockedCommand);
}

/**
 * DEV-000260: the text to send Sarvi when a chat message answers its open question — even a short "yes" / "no" (a run
 * needs 3+ characters, so a bare "no" says what it means). null = not an answer: talk it over first.
 */
export function questionAnswer(task: Parameters<typeof questionOpen>[0], text: string, said: "yes" | "no" | null): string | null {
  if (!said || !questionOpen(task)) return null;
  return text.trim().length >= 3 ? text : said === "yes" ? "yes" : "no, do not do that step";
}

/**
 * DEV-000231: may this person send Sarvi a new message on the task? While a question is open any message is taken as the
 * answer (Send back and Hold → In Process too), so only Master may.
 */
export const mayMessage = (task: Parameters<typeof questionOpen>[0], master: boolean) => master || !questionOpen(task);
