/**
 * Deploy queue (DEV: automatic order numbers + one deploy at a time).
 *
 * Every Sarvi task that waits to deploy (`approved`) or is deploying right now (`deploying`) is in its project's queue.
 * The number shown to the owner is `queuePos` = position in the CURRENT queue (1..length, no gaps, never a running
 * counter). It is rewritten whenever the queue changes: a task joins (approve), leaves (deployed / Hold / rejected)
 * or the owner moves one. `queueRank` is the stored sort key, `queueReason` the one-line why.
 *
 * Sarvi's order (see `insertAt`): oldest first, a ticket that touches the same files as a waiting one goes right after
 * it, and risky ones (env / config / rules / workflows) stay last. The owner can override it with `ceoQueueMove`.
 * Nothing here deploys anything.
 */
import { onDocumentUpdated } from "firebase-functions/v2/firestore";

import { db, fail, now } from "./shared.js";

/** Task statuses that count as "in the queue". `deploying` = the running job (first in the order). */
export const QUEUE_STATUSES = ["approved", "deploying"] as const;
const inQueue = (status: unknown) => (QUEUE_STATUSES as readonly string[]).includes(String(status));

/** Files that make a ticket risky: env / config / rules / CI / package files. Such tickets are deployed last. */
const RISKY = /(^|\/)(\.env[^/]*|firebase\.json|\.firebaserc|package(-lock)?\.json|deploy\.sh|[^/]*\.(rules|env)|firestore\.indexes\.json|[^/]*config[^/]*\.(json|ts|js|cjs|mjs|ya?ml)|projects\.json)$|(^|\/)\.github\//i;
const RISKY_WORDS = /\b(env|config(uration)?|secret|rules)\b/i;

export const isRiskyFile = (f: string) => RISKY.test(f);

interface Item {
  id: string;
  status: string;
  rank: number;
  approvedAt: number;
  files: string[];
  risky: boolean;
  pos: number | null;
  reason: string;
}

const millis = (v: unknown) => (v as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;

/** Tasks of the project that are in the queue, in order: the running one(s) first, then by stored rank, then oldest approval. */
async function loadQueue(pid: string): Promise<Item[]> {
  const snap = await db.collection("ceoTasks").where("status", "in", [...QUEUE_STATUSES]).get();
  return snap.docs
    .filter((d) => d.get("projectId") === pid)
    .map((d) => {
      const files = ((d.get("queueFiles") as unknown[] | undefined) ?? []).filter((x): x is string => typeof x === "string");
      return {
        id: d.id,
        status: String(d.get("status")),
        rank: typeof d.get("queueRank") === "number" ? (d.get("queueRank") as number) : Infinity,
        approvedAt: millis(d.get("approvedAt")),
        files,
        risky: d.get("queueRisky") === true,
        pos: typeof d.get("queuePos") === "number" ? (d.get("queuePos") as number) : null,
        reason: String(d.get("queueReason") ?? ""),
      };
    })
    .sort((a, b) => Number(b.status === "deploying") - Number(a.status === "deploying") || a.rank - b.rank || a.approvedAt - b.approvedAt);
}

/**
 * Where a newly approved ticket goes (0-based) and why:
 *  - risky → the very end;
 *  - shares a file with a waiting ticket → right after the last such ticket (so they deploy one after another);
 *  - otherwise → the end of the normal tickets (before the risky ones) = oldest first.
 */
export function insertAt(list: Pick<Item, "files" | "risky">[], files: string[], risky: boolean): { index: number; reason: string } {
  if (risky) return { index: list.length, reason: "Env / config / rules change — kept at the end so it is deployed last." };
  const firstRisky = list.findIndex((x) => x.risky);
  const end = firstRisky < 0 ? list.length : firstRisky;
  for (let j = end - 1; j >= 0; j--) {
    const shared = list[j].files.find((f) => files.includes(f));
    if (shared) return { index: j + 1, reason: `Touches the same file as #${j + 1} (${shared}) — deployed right after it.` };
  }
  return { index: end, reason: list.length ? "Oldest first — joined at the end of the queue." : "First in the queue." };
}

/** Write `queueRank` / `queuePos` for the queue in `ordered` order (only the tasks whose numbers changed). */
async function writeOrder(ordered: Item[], reasons: Map<string, string> = new Map()) {
  await Promise.all(
    ordered.map((it, i) => {
      const reason = reasons.get(it.id);
      if (it.pos === i + 1 && it.rank === i + 1 && reason === undefined) return null;
      return db.collection("ceoTasks").doc(it.id).update({ queueRank: i + 1, queuePos: i + 1, ...(reason !== undefined && { queueReason: reason }), updatedAt: now() });
    }),
  );
}

/** Task left the queue (deployed / Hold / rejected…): clear its number. */
async function clearTask(id: string) {
  await db.collection("ceoTasks").doc(id).update({ queuePos: null, queueRank: null, queueReason: null, queueFiles: null, queueRisky: null, queueManual: null });
}

/**
 * Numbers 1..N again, in the stored order. Tasks that never got a rank (approved before the queue existed) are
 * ranked by approval time — oldest first.
 */
export async function renumberQueue(pid: string) {
  const list = await loadQueue(pid);
  const reasons = new Map<string, string>();
  for (const it of list) if (!it.reason) reasons.set(it.id, "Oldest approved first.");
  await writeOrder(list, reasons);
}

/** A task was just approved: put it in its place in the project's queue and renumber. */
export async function enqueueTask(taskId: string, pid: string | null, files: string[], title: string) {
  if (!pid) return;
  const list = (await loadQueue(pid)).filter((x) => x.id !== taskId);
  const risky = files.some(isRiskyFile) || RISKY_WORDS.test(title);
  const at = insertAt(list, files, risky);
  const me = await db.collection("ceoTasks").doc(taskId).get();
  const mine: Item = { id: taskId, status: "approved", rank: 0, approvedAt: millis(me.get("approvedAt")), files, risky, pos: null, reason: "" };
  await db.collection("ceoTasks").doc(taskId).update({ queueFiles: files.slice(0, 60), queueRisky: risky, queueManual: false });
  const ordered = [...list.slice(0, at.index), mine, ...list.slice(at.index)];
  await writeOrder(ordered, new Map([[taskId, at.reason]]));
}

/** Files a task changed (from its `changes` rows) — used to find tickets that touch the same files. */
export async function taskFiles(taskId: string): Promise<string[]> {
  const rows = await db.collection("ceoTasks").doc(taskId).collection("changes").where("state", "==", "final").limit(200).get();
  return rows.docs.map((d) => String(d.get("path") ?? "")).filter(Boolean);
}

/**
 * The owner changes the order: move one waiting task to position `to` (1-based). The running task keeps the top
 * place — nothing can be moved before it, and it cannot be moved itself. (Called by `ceoQueueMove` in ceo.ts.)
 */
export async function moveInQueue(id: string, to: number, byName: string) {
  if (!id || !Number.isInteger(to) || to < 1) fail("invalid-argument", "ceoBadAction");
  const snap = await db.collection("ceoTasks").doc(id).get();
  if (!snap.exists) fail("not-found", "ceoBadTask");
  if (snap.get("status") !== "approved" || snap.get("pending") || snap.get("needsRunner") === true) fail("failed-precondition", "ceoBadAction");
  const pid = String(snap.get("projectId") ?? "");
  const list = await loadQueue(pid);
  const running = list.filter((x) => x.status === "deploying").length;
  const from = list.findIndex((x) => x.id === id);
  if (from < 0) fail("failed-precondition", "ceoBadAction");
  const target = Math.min(Math.max(to, running + 1), list.length) - 1;
  if (target === from) return;
  const [mine] = list.splice(from, 1);
  list.splice(target, 0, mine);
  await writeOrder(list, new Map([[id, `Moved by ${byName} to #${target + 1}.`]]));
  await db.collection("ceoTasks").doc(id).update({ queueManual: true });
}

/**
 * Keeps the numbers right when a task joins or leaves the queue by any route (deployed, Hold, rejected, retry…):
 * a task that left gets its number cleared and the rest are renumbered 1..N.
 */
export const onCeoTaskQueue = onDocumentUpdated("ceoTasks/{id}", async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after) return;
  const was = inQueue(before.status);
  const is = inQueue(after.status);
  if (!was && !is) return;
  const pid = String(after.projectId ?? before.projectId ?? "");
  if (was && !is) {
    if (after.queuePos != null || after.queueRank != null) await clearTask(event.params.id);
    if (pid) await renumberQueue(pid);
    return;
  }
  // Joined without `enqueueTask` (e.g. Hold → approved by retry): give it a place at the end.
  if (!was && is && typeof after.queuePos !== "number" && pid) await enqueueTask(event.params.id, pid, await taskFiles(event.params.id), String(after.command ?? ""));
});

/** Ticket mirror: what the ticket page shows (`deployQueue`: position, total, reason) — super-admin-only `ceoTasks` stay private. */
export async function queueView(pid: string): Promise<Map<string, { pos: number; total: number; reason: string; running: boolean }>> {
  const list = await loadQueue(pid);
  return new Map(list.map((x, i) => [x.id, { pos: i + 1, total: list.length, reason: x.reason, running: x.status === "deploying" }]));
}
