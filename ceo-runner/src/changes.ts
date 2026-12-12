/**
 * File-wise changes of a task → `ceoTasks/{id}/changes/{doc}` so the CEO can see them in the chat:
 *  - live  : while the agent works, from its Edit / Write calls (file, +lines / -lines, last snippet)
 *  - final : after the commit, the real `git diff` per file (what review shows; per-file Discard works on these)
 */
import type { CollectionReference, DocumentReference } from "firebase-admin/firestore";

import type { AgentEdit } from "./claude.ts";
import { now } from "./firebase.ts";
import type { Project } from "./projects.ts";
import { q, run, sh } from "./sh.ts";

/** Firestore doc is 1 MB — keep each patch well below. */
const MAX_PATCH = 30_000;
const MAX_FILES = 80;
const MAX_LIVE_SNIPPET = 4_000;

/** Doc id from a repo path (`/` is not allowed in ids). */
export const changeId = (path: string) => Buffer.from(path).toString("base64url").slice(0, 700);

const lines = (s: string) => (s ? s.replace(/\n$/, "").split("\n").length : 0);

/** Small `- old / + new` text for one agent edit (not a real diff — the real one replaces it after the commit). */
function snippet(e: AgentEdit) {
  const cut = (s: string) => (s.length > 1200 ? `${s.slice(0, 1200)}\n…` : s);
  const minus = e.oldText ? cut(e.oldText).split("\n").map((l) => `-${l}`).join("\n") : "";
  const plus = e.newText ? cut(e.newText).split("\n").map((l) => `+${l}`).join("\n") : "";
  return [minus, plus].filter(Boolean).join("\n");
}

export async function clearChanges(ref: DocumentReference) {
  const col = ref.collection("changes");
  for (;;) {
    const snap = await col.limit(200).get();
    if (snap.empty) return;
    const batch = ref.firestore.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}

/** Collects the agent's edits and writes them (debounced) while it works. */
export class LiveChanges {
  private files = new Map<string, { add: number; del: number; edits: number; last: string; written: boolean }>();
  private dirty = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly col: CollectionReference;

  constructor(ref: DocumentReference) {
    this.col = ref.collection("changes");
  }

  add = (e: AgentEdit) => {
    const f = this.files.get(e.path) ?? { add: 0, del: 0, edits: 0, last: "", written: false };
    f.add += lines(e.newText);
    f.del += lines(e.oldText);
    f.edits += 1;
    f.last = snippet(e).slice(0, MAX_LIVE_SNIPPET);
    this.files.set(e.path, f);
    this.dirty.add(e.path);
    this.timer ??= setTimeout(() => void this.flush(), 2000);
  };

  async flush() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const todo = [...this.dirty];
    this.dirty.clear();
    await Promise.all(
      todo.map((path) => {
        const f = this.files.get(path)!;
        return this.col
          .doc(changeId(path))
          .set({ path, state: "live", status: "modified", add: f.add, del: f.del, edits: f.edits, patch: f.last, updatedAt: now() })
          .catch(() => {});
      }),
    );
  }
}

const STATUS: Record<string, "added" | "deleted" | "modified"> = { A: "added", D: "deleted" };

/** Real per-file diff of the task branch against production → Firestore (replaces the live rows). */
export async function publishChanges(p: Project, dir: string, ref: DocumentReference) {
  const base = `${p.remotes[0]}/${p.branch}`;
  const rows = (await run(`git diff --name-status --no-renames ${q(base)}...HEAD`, dir)).split("\n").filter(Boolean);
  const nums = new Map<string, { add: number; del: number; binary: boolean }>();
  for (const l of (await run(`git diff --numstat --no-renames ${q(base)}...HEAD`, dir)).split("\n").filter(Boolean)) {
    const [a, d, ...rest] = l.split("\t");
    nums.set(rest.join("\t"), { add: Number(a) || 0, del: Number(d) || 0, binary: a === "-" });
  }
  await clearChanges(ref);
  const col = ref.collection("changes");
  for (const row of rows.slice(0, MAX_FILES)) {
    const [st, ...rest] = row.split("\t");
    const path = rest.join("\t");
    const n = nums.get(path) ?? { add: 0, del: 0, binary: false };
    let patch = "";
    if (n.binary) patch = "Binary file";
    else {
      const r = await sh(`git diff --no-renames -U3 ${q(base)}...HEAD -- ${q(path)}`, dir);
      // Drop the `diff --git` / `index` header lines; keep `@@` hunks.
      patch = r.out.split("\n").filter((l, i, all) => i >= all.findIndex((x) => x.startsWith("@@"))).join("\n");
      if (patch.length > MAX_PATCH) patch = `${patch.slice(0, MAX_PATCH)}\n… (diff cut — too long to show)`;
    }
    await col.doc(changeId(path)).set({ path, state: "final", status: STATUS[st[0]] ?? "modified", add: n.add, del: n.del, binary: n.binary, patch, updatedAt: now() });
  }
}
