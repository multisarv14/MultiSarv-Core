/**
 * DEV-000258: no message to Sarvi is ever lost. The pure rules behind ceoDiscuss.ts:
 * - one reply at a time per chat; a message sent while Sarvi is still replying waits in the chat's `inbox`;
 * - a message sent while Sarvi works on a task waits on the task (`pendingMessages`);
 * - everything that waited is answered together, in order, with the next reply.
 */
import { filesOf } from "./discussFiles.js";

/** A message that waits for Sarvi. */
export interface Queued {
  id: string;
  text: string;
  /** Epoch ms. */
  at: number;
  byName?: string;
  /** DEV-000264: files sent with it (Storage paths of the Sarvi page). */
  files?: { path: string; name: string; type: string; size: number }[];
}

/** How long a reply may hold the chat. A stopped function frees it after this. */
export const BUSY_MS = 100_000;
/** At most this many waiting messages per chat or task (a runaway client cannot fill the document). */
export const MAX_QUEUED = 30;
/** Longest text Sarvi gets for one turn after joining the waiting messages. */
export const MAX_JOINED = 12_000;
/** Task statuses in which Sarvi is working: a message waits until the run ends. */
export const TASK_BUSY = ["routing", "working", "deploying", "releasing"];

const millis = (v: unknown): number => {
  if (v instanceof Date) return v.getTime();
  if (typeof v === "number") return v;
  const t = v as { toMillis?: () => number } | null | undefined;
  return typeof t?.toMillis === "function" ? t.toMillis() : 0;
};

/** Sarvi is still writing a reply in this chat. */
export const replying = (busyUntil: unknown, nowMs: number) => millis(busyUntil) > nowMs;

/** Sarvi is working on the task (its message box only queues). */
export const taskBusy = (task: { status?: unknown; waiting?: unknown }) => task.waiting === true || TASK_BUSY.includes(String(task.status ?? ""));

/** Only well-formed entries, oldest first. */
export function queuedOf(v: unknown): Queued[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .map((x) => {
      const files = filesOf(x.files);
      return { id: String(x.id ?? ""), text: typeof x.text === "string" ? x.text : "", at: millis(x.at), ...(typeof x.byName === "string" && { byName: x.byName }), ...(files.length && { files }) };
    })
    .filter((x) => x.id && x.text.trim())
    .sort((a, b) => a.at - b.at);
}

/** Adds one message; false = the list is full. */
export function addQueued(list: Queued[], item: Queued): Queued[] | false {
  if (list.length >= MAX_QUEUED) return false;
  return [...list, item];
}

export const removeQueued = (list: Queued[], id: string) => list.filter((x) => x.id !== id);

/** The waiting messages and the new one as one turn: each message keeps its own lines, in the order sent. */
export function joinTexts(texts: string[]): string {
  const parts = texts.map((t) => t.trim()).filter(Boolean);
  const joined = parts.join("\n\n");
  return joined.length > MAX_JOINED ? joined.slice(0, MAX_JOINED) : joined;
}
