/**
 * Deploy queue (DEV: automatic order numbers + one deploy at a time).
 *
 * Every Sarvi task that waits to deploy (`approved`) or is deploying right now (`deploying`) is in its project's queue.
 * The number shown to the owner is `queuePos` = position in the CURRENT queue (1..length, no gaps, never a running
 * counter). It is rewritten whenever the queue changes: a task joins (approve), leaves (deployed / Hold / rejected)
 * or the owner moves one. `queueRank` is the stored sort key, `queueReason` the one-line why.
 *
 * Sarvi's order (see `arrange`) is the TECHNICAL order, never approval order: shared/types → backend → web/mobile UI →
 * env / config / rules last; same-file tickets stay together. A newly approved ticket takes its technical place and the
 * ones after it shift down by one; every ticket gets its own reason. The owner can override with `ceoQueueMove`.
 * Nothing here deploys anything.
 */
import { onDocumentUpdated } from "firebase-functions/v2/firestore";

import { db, fail, now } from "./shared.js";

/** Task statuses that count as "in the queue". `deploying` = the running job (first in the order). */
export const QUEUE_STATUSES = ["approved", "deploying"] as const;
const inQueue = (status: unknown) => (QUEUE_STATUSES as readonly string[]).includes(String(status));

/** Files that make a ticket risky: env / config / rules / CI / package files. Such tickets are deployed last. */
const RISKY = /(^|\/)(\.env[^/]*|firebase\.json|\.firebaserc|package(-lock)?\.json|deploy\.sh|[^/]*\.(rules|env)|firestore\.indexes\.json|[^/]*config[^/]*\.(json|ts|js|cjs|mjs|ya?ml)|projects\.json)$|(^|\/)\.github\//i;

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
  manual: boolean;
}

const millis = (v: unknown) => (v as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;

/** Tasks of the project that are in the queue, in stored order. Files are back-filled from the task's changes when missing. */
async function loadQueue(pid: string): Promise<Item[]> {
  const snap = await db.collection("ceoTasks").where("status", "in", [...QUEUE_STATUSES]).get();
  const items = await Promise.all(
    snap.docs
      .filter((d) => d.get("projectId") === pid)
      .map(async (d): Promise<Item> => {
        let files = ((d.get("queueFiles") as unknown[] | undefined) ?? []).filter((x): x is string => typeof x === "string");
        if (!files.length) files = (await taskFiles(d.id)).slice(0, 60);
        return {
          id: d.id,
          status: String(d.get("status")),
          rank: typeof d.get("queueRank") === "number" ? (d.get("queueRank") as number) : Infinity,
          approvedAt: millis(d.get("approvedAt")),
          files,
          // Risk comes from the files only (a title word such as "rules" must not push a UI ticket to the end).
          risky: files.some(isRiskyFile),
          pos: typeof d.get("queuePos") === "number" ? (d.get("queuePos") as number) : null,
          reason: String(d.get("queueReason") ?? ""),
          manual: d.get("queueManual") === true,
        };
      }),
  );
  return items.sort((a, b) => Number(b.status === "deploying") - Number(a.status === "deploying") || a.rank - b.rank || a.approvedAt - b.approvedAt);
}

/** Technical layer: 0 shared data / types (others build on it), 1 backend, 2 web / mobile UI, 3 env / config / rules (last). */
function layerOf(it: Pick<Item, "files" | "risky">): number {
  if (it.risky) return 3;
  if (it.files.some((f) => /(^|\/)(types?|models?|shared)(\/|\.)/i.test(f))) return 0;
  if (it.files.some((f) => f.startsWith("core/"))) return 1;
  return 2;
}
const LAYER_WHY = [
  (f: string) => `Shared data / types (${f}) — other tickets build on it, so it goes first.`,
  (f: string) => `Backend change (${f}) — deployed before the web / mobile screens that call it.`,
  (f: string) => `Web / mobile UI only (${f}) — no backend dependency, so it follows the backend tickets.`,
  (f: string) => `Env / config / rules change (${f}) — deployed last, after the code that uses it.`,
];

type Arrangeable = Pick<Item, "id" | "status" | "files" | "risky" | "approvedAt" | "manual" | "reason">;

/**
 * The technical order of the whole queue (never approval order): the running ticket first; tickets the owner moved keep
 * their place; the rest go by layer (shared → backend → UI → env / config), tickets that touch the same file stay
 * together (right after the first one), and only inside the same layer the oldest approval goes first.
 * Returns the order plus each ticket's own reason.
 */
export function arrange<T extends Arrangeable>(list: T[]): { ordered: T[]; reasons: Map<string, string> } {
  const running = list.filter((x) => x.status === "deploying");
  const rest = list.filter((x) => x.status !== "deploying");
  const free = rest.filter((x) => !x.manual).sort((a, b) => layerOf(a) - layerOf(b) || a.approvedAt - b.approvedAt);
  const grouped: T[] = [];
  while (free.length) {
    const group = [free.shift() as T];
    for (let k = 0; k < free.length; ) {
      if (layerOf(free[k]) === layerOf(group[0]) && group.some((g) => g.files.some((f) => free[k].files.includes(f)))) group.push(...free.splice(k, 1));
      else k++;
    }
    grouped.push(...group);
  }
  const ordered: T[] = [...running];
  let gi = 0;
  for (const x of rest) ordered.push(x.manual ? x : grouped[gi++]);
  const reasons = new Map<string, string>();
  ordered.forEach((it, i) => {
    if (it.status === "deploying") return void reasons.set(it.id, "Deploying now.");
    if (it.manual) return void reasons.set(it.id, it.reason || `Moved by the owner to #${i + 1}.`);
    const layer = layerOf(it);
    for (let j = i - 1; j >= 0; j--) {
      const shared = ordered[j].files.find((f) => it.files.includes(f));
      if (shared && layerOf(ordered[j]) === layer) return void reasons.set(it.id, `Touches the same file as #${j + 1} (${shared}) — deployed right after it to avoid a merge conflict.`);
    }
    const f = layer === 3 ? it.files.find(isRiskyFile) : it.files[0];
    const why = f ? LAYER_WHY[layer](f) : "No changed files recorded yet — placed by approval time.";
    reasons.set(it.id, i === 0 ? `${why} First in the queue.` : why);
  });
  return { ordered, reasons };
}

/** Write `queueRank` / `queuePos` / reason for the queue in `ordered` order (only what changed). */
async function writeOrder(ordered: Item[], reasons: Map<string, string>) {
  await Promise.all(
    ordered.map((it, i) => {
      const reason = reasons.get(it.id) ?? it.reason;
      if (it.pos === i + 1 && it.rank === i + 1 && reason === it.reason) return null;
      return db.collection("ceoTasks").doc(it.id).update({ queueRank: i + 1, queuePos: i + 1, queueReason: reason, queueFiles: it.files.slice(0, 60), queueRisky: it.risky, updatedAt: now() });
    }),
  );
}

/** Task left the queue (deployed / Hold / rejected…): clear its number. */
async function clearTask(id: string) {
  await db.collection("ceoTasks").doc(id).update({ queuePos: null, queueRank: null, queueReason: null, queueFiles: null, queueRisky: null, queueManual: null });
}

/** Re-checks the whole queue order and writes numbers 1..N plus each ticket's own reason. Runs on every add / remove. */
export async function renumberQueue(pid: string) {
  const { ordered, reasons } = arrange(await loadQueue(pid));
  await writeOrder(ordered, reasons);
}

/** A task was just approved: it takes its technical place in the project's queue; the tickets after it shift down by one. */
export async function enqueueTask(taskId: string, pid: string | null, files: string[], _title?: string) {
  if (!pid) return;
  await db.collection("ceoTasks").doc(taskId).update({ queueFiles: files.slice(0, 60), queueManual: false });
  await renumberQueue(pid);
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
  await db.collection("ceoTasks").doc(id).update({ queueManual: true });
  await writeOrder(list, new Map([[id, `Moved by ${byName} to #${target + 1}.`]]));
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
  // Joined without `enqueueTask` (e.g. Hold → approved by retry): give it its technical place.
  if (!was && is && typeof after.queuePos !== "number" && pid) await enqueueTask(event.params.id, pid, await taskFiles(event.params.id), String(after.command ?? ""));
});

/** Ticket mirror: what the ticket page shows (`deployQueue`: position, total, reason) — super-admin-only `ceoTasks` stay private. */
export async function queueView(pid: string): Promise<Map<string, { pos: number; total: number; reason: string; running: boolean }>> {
  const list = await loadQueue(pid);
  return new Map(list.map((x, i) => [x.id, { pos: i + 1, total: list.length, reason: x.reason, running: x.status === "deploying" }]));
}
