/**
 * Agent cha shikne. Pratyek kaam sampla ki ("ajun badal" sangitla, approve, radd) tya sambhashanatun
 * kayamche niyam kadhto:
 *   - `ceoProjects/{id}/lessons` — tya project che (naav, rachna, tumhala kay avadta / nako);
 *   - `ceoLessons` — sagalya projects la lagu (kamachi padhat, bhasha, UI chi avad).
 * Pudhchya pratyek command la he niyam agent chya system prompt madhe jatat. Panel varun chukicha niyam kadhta yeto.
 */
import type { CollectionReference, DocumentReference } from "firebase-admin/firestore";

import { askJson, type AskFailure } from "./claude.ts";
import { db, now } from "./firebase.ts";
import { logError } from "./joblog.ts";

export interface Lesson {
  id: string;
  text: string;
  scope: "project" | "global";
  topic?: string | null;
  /** Pinned by the CEO — always in the prompt, never merged or removed by the tidy step. */
  pinned?: boolean;
}

/** Most lessons per scope in one prompt. The tidy step keeps each list well under this. */
const PROMPT_CAP = { project: 40, global: 30 } as const;
/** Above this many active lessons in one list, the tidy step merges / removes. */
const TIDY_OVER = 30;
const FETCH = 200;
const TOPICS = ["purpose", "users", "features", "code", "database", "deploy", "rules", "pending"];
/** Words in a command that point to a checklist topic (only used to rank lessons). */
const TOPIC_WORDS: Record<string, string[]> = {
  deploy: ["deploy", "release", "apk", "live", "hosting", "merge", "push"],
  database: ["firestore", "database", "collection", "rules", "index", "data", "query"],
  code: ["code", "file", "folder", "component", "function", "refactor", "build", "typecheck"],
  users: ["user", "admin", "role", "login", "permission", "profile"],
  features: ["page", "screen", "button", "feature", "menu", "list", "filter", "ticket", "chat"],
  purpose: ["purpose", "product", "logo", "brand"],
};

/** Never store passwords / keys / tokens (same patterns as core/functions/src/ceo.ts). */
export const SECRET = [
  /\b(pass(word|wd)?|pwd|secret|api[_ -]?key|token|private[_ -]?key|credential)s?\b\s*(is|=|:)/i,
  /\bAIza[\w-]{20,}/,
  /\bsk-[\w-]{16,}/,
  /\b(ghp|gho|ghs|github_pat)_\w{16,}/,
  /-----BEGIN [A-Z ]*KEY/,
  /\b[A-Za-z0-9+/_=-]{40,}\b/,
];

const projectCol = (projectId: string) => db.collection("ceoProjects").doc(projectId).collection("lessons");
const globalCol = () => db.collection("ceoLessons");

/** Active lessons (not removed by the tidy step), newest first. Removed ones stay in Firestore for the panel and undo. */
async function list(col: CollectionReference, scope: Lesson["scope"]): Promise<Lesson[]> {
  const snap = await col.orderBy("createdAt", "desc").limit(FETCH).get();
  return snap.docs
    .filter((d) => d.get("removed") !== true)
    .map((d) => ({ id: d.id, text: String(d.get("text") ?? ""), scope, topic: (d.get("topic") as string | null) ?? null, pinned: d.get("pinned") === true }))
    .filter((l) => l.text);
}

const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9]{4,}/g) ?? []);

/** How well a lesson fits the command: shared keywords, plus its topic when the command mentions that topic. */
function relevance(l: Lesson, cmd: Set<string>): number {
  let n = 0;
  for (const w of words(l.text)) if (cmd.has(w)) n += 2;
  if (l.topic && TOPIC_WORDS[l.topic]?.some((w) => [...cmd].some((c) => c.startsWith(w)))) n += 3;
  return n;
}

/**
 * Pinned lessons always come first. If everything fits under the cap, everything is included (newest first).
 * Only when a list is over the cap (tidy has not caught up) the rest is ranked by relevance to the command, then by date.
 * `left` = how many were not included, so the prompt can say so — nothing disappears silently.
 */
function pickFor(all: Lesson[], cap: number, command: string): { used: Lesson[]; left: number } {
  const pinned = all.filter((l) => l.pinned);
  const rest = all.filter((l) => !l.pinned);
  const room = Math.max(0, cap - pinned.length);
  if (rest.length <= room) return { used: [...pinned, ...rest], left: 0 };
  const cmd = words(command);
  const ranked = rest.map((l, i) => ({ l, i, r: relevance(l, cmd) })).sort((a, b) => b.r - a.r || a.i - b.i);
  const keep = new Set(ranked.slice(0, room).map((x) => x.l.id));
  return { used: [...pinned, ...rest.filter((l) => keep.has(l.id))], left: rest.length - room };
}

export interface LessonSet {
  lessons: Lesson[];
  left: number;
}

export async function lessonSetFor(projectId: string | null, command = ""): Promise<LessonSet> {
  const [mine, all] = await Promise.all([projectId ? list(projectCol(projectId), "project") : [], list(globalCol(), "global")]);
  const a = pickFor(mine, PROMPT_CAP.project, command);
  const b = pickFor(all, PROMPT_CAP.global, command);
  return { lessons: [...a.used, ...b.used], left: a.left + b.left };
}

export async function lessonsFor(projectId: string | null, command = ""): Promise<Lesson[]> {
  return (await lessonSetFor(projectId, command)).lessons;
}

/** Add a common rule once (matched by exact text) — used for rules the runner itself enforces. */
export async function ensureGlobalLesson(text: string) {
  const dup = await globalCol().where("text", "==", text).limit(5).get();
  // Pinned: the runner enforces this rule itself, so the tidy step must never merge it away.
  if (!dup.docs.some((d) => d.get("removed") !== true)) await globalCol().add({ text, kind: "rule", topic: null, source: "runner", outcome: "approved", pinned: true, createdAt: now() });
}

/** DEV-000265: a runner rule replaced by a newer wording is marked removed (kept for history), matched by exact text. */
export async function retireGlobalLesson(text: string) {
  const old = await globalCol().where("text", "==", text).limit(5).get();
  for (const d of old.docs) if (d.get("removed") !== true && d.get("source") === "runner") await d.ref.update({ removed: true, removedAt: now() });
}

/** System prompt cha bhag. */
export function lessonsPrompt(set: LessonSet): string {
  const { lessons, left } = set;
  if (!lessons.length) return "";
  const lines = (scope: Lesson["scope"]) => lessons.filter((l) => l.scope === scope).map((l) => `- ${l.pinned ? "[pinned] " : ""}${l.text}`);
  return [
    "Lessons learned from the CEO's earlier feedback — follow them unless the new command says otherwise:",
    ...lines("project"),
    ...(lines("global").length ? ["(All projects:)", ...lines("global")] : []),
    ...(left ? [`(${left} more saved lessons matched this command less and are not listed.)`] : []),
  ].join("\n");
}

// ── Notes from "What Sarvi learned": About you / About MultiSarv / project checklist ──
const NOTE_MAX = 30;
const NOTE_CHARS = 300;
const SECTION_CHARS = 2000;

/** One section: `- ` lines, newest first, secret-looking notes skipped, capped at 2000 chars in total. */
export function noteSection(title: string, texts: string[]): string {
  const lines: string[] = [];
  let size = title.length;
  for (const raw of texts) {
    const t = raw.replace(/\s+/g, " ").trim().slice(0, NOTE_CHARS);
    if (!t || SECRET.some((r) => r.test(t))) continue;
    if (lines.length >= NOTE_MAX || size + t.length + 3 > SECTION_CHARS) break;
    lines.push(`- ${t}`);
    size += t.length + 3;
  }
  return lines.length ? [title, ...lines].join("\n") : "";
}

/** Read one source; a read error is logged and gives no notes — it must never stop the job. */
async function safeRead(what: string, read: () => Promise<string[]>): Promise<string[]> {
  try {
    return await read();
  } catch (e) {
    logError(`memory read (${what})`, e);
    return [];
  }
}

/** System prompt part: About you, About MultiSarv (`ceoMemory`) and the project checklist (`knowledge`). */
export async function memoryPrompt(projectId: string | null): Promise<string> {
  const about = (kind: "you" | "company") =>
    safeRead(`ceoMemory ${kind}`, async () => {
      const snap = await db.collection("ceoMemory").orderBy("createdAt", "desc").limit(200).get();
      return snap.docs.filter((d) => (d.get("about") === "company" ? "company" : "you") === kind).map((d) => String(d.get("text") ?? ""));
    });
  const checklist = projectId
    ? safeRead("knowledge", async () => {
        const snap = await db.collection("ceoProjects").doc(projectId).collection("knowledge").get();
        return snap.docs.map((d) => {
          const parts = [d.get("note"), d.get("nextStep") && `next: ${d.get("nextStep")}`, d.get("needs") && `needs: ${d.get("needs")}`].filter((x) => typeof x === "string" && x);
          return `${d.id} (${String(d.get("status") ?? "unknown")})${parts.length ? ` — ${parts.join("; ")}` : ""}`;
        });
      })
    : Promise.resolve([] as string[]);
  // DEV-000261: rules the CEO taught Sarvi in chat ("remember this", Core Chat and the Sarvi page). Only Master can
  // save them (functions sarviChat.ts / discussRules.ts / ceoKnow), so every one is the CEO's. Newest first.
  const chatRules = safeRead("sarviChatRules", async () => {
    const snap = await db.collection("sarviChatRules").limit(50).get();
    const at = (d: (typeof snap.docs)[number]) => (d.get("at") as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
    return [...snap.docs].sort((a, b) => at(b) - at(a)).map((d) => String(d.get("text") ?? ""));
  });
  const [you, company, list, rules] = await Promise.all([about("you"), about("company"), checklist, chatRules]);
  return [
    noteSection("Standing rules from the CEO (told in chat; follow them):", rules),
    noteSection("About the CEO (notes from the CEO):", you),
    noteSection("About MultiSarv (notes from the CEO):", company),
    noteSection("Project checklist (set by the CEO for this project):", list),
  ]
    .filter(Boolean)
    .join("\n");
}

const SCHEMA = {
  type: "object",
  properties: {
    lessons: {
      type: "array",
      maxItems: 3,
      items: {
        type: "object",
        properties: {
          text: { type: "string", description: "One imperative rule, max 200 characters, in English" },
          scope: { type: "string", enum: ["project", "global"] },
          kind: { type: "string", enum: ["lesson", "fact", "rule"], description: "fact = true about the project; rule = how to work; lesson = a correction" },
          topic: { type: "string", enum: [...TOPICS, "none"], description: "Project checklist topic this belongs to, or none" },
        },
        required: ["text", "scope", "kind", "topic"],
      },
    },
  },
  required: ["lessons"],
};

/**
 * Task chya sambhashanatun navin niyam (0–3). `outcome` — ka shiknyachi vel ali.
 * Chuk zali tar kaam thambat nahi (shikne he jasticha bhag).
 * Returns `{ retryAt }` when Claude gave no answer (usage limit → after the reset Claude reported, else null = soon),
 * so the caller can schedule a retry and tell the task chat. Returns nothing when learning worked.
 */
export type LearnFail = { limit: boolean; retryAt: Date | null };

export async function learn(task: DocumentReference, projectId: string | null, outcome: "changes" | "approved" | "rejected", cwd: string): Promise<LearnFail | void> {
  const events = await task.collection("events").orderBy("at", "asc").get();
  const talk = events.docs
    .map((d) => d.data())
    .filter((e) => (e.role === "you" || e.role === "ceo") && e.text)
    .map((e) => `${e.role === "you" ? "CEO (human)" : "Agent"}: ${String(e.text).slice(0, 1500)}`)
    .join("\n\n");
  if (!talk) return;
  const known = await lessonsFor(projectId, talk);
  const prompt = [
    "You maintain a list of durable rules for a coding agent, learned from its human boss's feedback.",
    `The conversation below just ended with: ${outcome === "changes" ? "the human asking for corrections" : outcome === "approved" ? "the human approving and deploying the work" : "the human discarding the work"}.`,
    "Extract at most 3 NEW rules that would make the agent's NEXT, different task on this project better.",
    "Only keep what generalises: preferences, conventions, things the human corrected or rejected, facts about the project.",
    "Never record passwords, keys, tokens or other secrets.",
    "Do not record the task itself, one-off details, or anything already in the known rules. Return an empty list if nothing new.",
    'scope "project" = only this project; "global" = how the human wants all work done.',
    known.length ? `\nKnown rules:\n${known.map((l) => `- (${l.scope}) ${l.text}`).join("\n")}` : "",
    `\nConversation:\n${talk.slice(-12000)}`,
  ].join("\n");
  const failure: AskFailure = {};
  const r = await askJson<{ lessons: { text: string; scope: Lesson["scope"]; kind?: string; topic?: string }[] }>(prompt, SCHEMA, cwd, { failure });
  if (!r) return { limit: !!failure.limit, retryAt: failure.resetsAt ?? null };
  const seen = new Set(known.map((l) => l.text.toLowerCase()));
  for (const l of (r.lessons ?? []).slice(0, 3)) {
    const text = l.text?.trim().slice(0, 300);
    if (!text || seen.has(text.toLowerCase()) || SECRET.some((r) => r.test(text))) continue;
    const scope = l.scope === "global" || !projectId ? "global" : "project";
    await (scope === "project" ? projectCol(projectId!) : globalCol()).add({
      text,
      kind: ["lesson", "fact", "rule"].includes(l.kind ?? "") ? l.kind : "lesson",
      topic: TOPICS.includes(l.topic ?? "") ? l.topic : null,
      source: task.id,
      outcome,
      createdAt: now(),
    });
    await task.collection("events").add({ role: "system", text: `🧠 Shikla: ${text}`, at: now() });
  }
  // Keep the lists short: merge similar lessons, remove contradicted ones (shown on the panel, CEO can undo).
  // A tidy failure never fails the learn step — it is tried again after the next task.
  await tidyAll(task, projectId, cwd).catch((e) => logError("tidy", e));
}

// ── Tidy: merge similar lessons, drop contradicted ones, never lose anything silently ──

const TIDY_SCHEMA = {
  type: "object",
  properties: {
    merges: {
      type: "array",
      items: {
        type: "object",
        properties: {
          ids: { type: "array", minItems: 2, items: { type: "string" }, description: "ids of the lessons that say (nearly) the same thing" },
          text: { type: "string", description: "One imperative rule, max 250 characters, English, keeping every detail of the merged ones" },
        },
        required: ["ids", "text"],
      },
    },
    removes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string", description: "id of the OLDER lesson that a newer lesson contradicts or replaces" },
          newerId: { type: "string", description: "id of the newer lesson that contradicts it" },
          reason: { type: "string", description: "One short sentence" },
        },
        required: ["id", "newerId", "reason"],
      },
    },
  },
  required: ["merges", "removes"],
};

/** Tidy the project's list and the global list when either has grown past TIDY_OVER. */
async function tidyAll(task: DocumentReference, projectId: string | null, cwd: string) {
  const lists: [CollectionReference, Lesson["scope"]][] = [[globalCol(), "global"]];
  if (projectId) lists.unshift([projectCol(projectId), "project"]);
  for (const [col, scope] of lists) {
    const done = await tidy(col, scope, cwd);
    if (done) await task.collection("events").add({ role: "system", text: `🧹 Lessons tidied (${scope === "project" ? "this project" : "all projects"}): ${done.merged} merged, ${done.removed} removed. See "What Sarvi learned" — you can undo it there.`, at: now() });
  }
}

/**
 * One tidy pass. Pinned lessons are shown to Claude as context but can never be merged or removed.
 * Nothing is deleted: originals get `removed: true` + the reason (and `mergedInto`), all under one `tidyBatch` id
 * so the panel can show the change and undo it in one click.
 */
export async function tidy(col: CollectionReference, scope: Lesson["scope"], cwd: string): Promise<{ merged: number; removed: number } | null> {
  const active = await list(col, scope);
  if (active.length <= TIDY_OVER) return null;
  const pinned = active.filter((l) => l.pinned);
  const open = active.filter((l) => !l.pinned);
  const byId = new Map(open.map((l, i) => [l.id, { l, i }]));
  const prompt = [
    "You tidy a list of durable rules kept for a coding agent. The list is newest first.",
    `It has ${active.length} rules; bring it down to about ${TIDY_OVER - 5} by:`,
    "1. merging rules that say the same or nearly the same thing into ONE rule that keeps every detail (give the ids to merge, 2 or more);",
    "2. removing an OLDER rule only when a NEWER rule clearly contradicts or replaces it (give both ids and a short reason).",
    "Never touch a rule that is just different. Never invent facts. Never include passwords, keys or tokens. A rule may appear in only one merge or removal.",
    pinned.length ? `\nPinned (context only, never merge or remove):\n${pinned.map((l) => `- ${l.text}`).join("\n")}` : "",
    `\nRules:\n${open.map((l) => `- id=${l.id}: ${l.text}`).join("\n")}`,
  ].join("\n");
  const r = await askJson<{ merges: { ids: string[]; text: string }[]; removes: { id: string; newerId: string; reason: string }[] }>(prompt, TIDY_SCHEMA, cwd);
  if (!r) return null;

  const batch = `tidy-${Date.now().toString(36)}`;
  const used = new Set<string>();
  let merged = 0;
  let removed = 0;
  for (const m of r.merges ?? []) {
    const ids = [...new Set(m.ids ?? [])].filter((id) => byId.has(id) && !used.has(id));
    const text = m.text?.trim().slice(0, 300);
    if (ids.length < 2 || !text || SECRET.some((x) => x.test(text))) continue;
    ids.forEach((id) => used.add(id));
    const first = byId.get(ids[0])!.l;
    const kinds = new Set((await Promise.all(ids.map((id) => col.doc(id).get()))).map((d) => d.get("kind")));
    const ref = await col.add({
      text,
      kind: kinds.size === 1 ? [...kinds][0] : "rule",
      topic: first.topic ?? null,
      source: "tidy",
      tidyBatch: batch,
      mergedFrom: ids,
      // Sorts as the newest of the merged ones, so the order by date stays sensible.
      createdAt: now(),
    });
    await Promise.all(ids.map((id) => col.doc(id).update({ removed: true, removedAt: now(), removedReason: "Merged into a shorter rule", mergedInto: ref.id, tidyBatch: batch })));
    merged += ids.length;
  }
  for (const x of r.removes ?? []) {
    const old = byId.get(x.id);
    const newer = byId.get(x.newerId);
    // The replacing rule must really be newer (smaller index = newer) and still active.
    if (!old || !newer || used.has(x.id) || used.has(x.newerId) || newer.i >= old.i) continue;
    used.add(x.id);
    await col.doc(x.id).update({ removed: true, removedAt: now(), removedReason: `Replaced by a newer rule: ${(x.reason ?? "").trim().slice(0, 200)}`, replacedBy: x.newerId, tidyBatch: batch });
    removed++;
  }
  if (!merged && !removed) return null;
  return { merged, removed };
}

const STUDY_SCHEMA = {
  type: "object",
  properties: {
    facts: {
      type: "array",
      maxItems: 8,
      items: {
        type: "object",
        properties: {
          text: { type: "string", description: "One factual statement about the project, max 200 characters, English" },
          topic: { type: "string", enum: TOPICS.filter((t) => t !== "pending" && t !== "rules") },
        },
        required: ["text", "topic"],
      },
    },
    missing: { type: "array", maxItems: 6, items: { type: "string" }, description: "Things that could not be found in the repo and need the CEO to answer" },
  },
  required: ["facts", "missing"],
};

/**
 * "Learn now": read the project's repo (read-only) and record facts for the gap topics.
 * Returns what was saved + what Claude could not find, or null if Claude gave no answer.
 */
export async function studyProject(projectId: string, topics: string[], taskId: string, cwd: string, meta: { costUsd?: number }) {
  const known = await lessonsFor(projectId);
  const prompt = [
    "You are Sarvi, a coding agent learning a project so it can work on it later. Read this repository (read-only; do not change anything).",
    `Find durable facts for these topics only: ${topics.join(", ")}.`,
    "Only state what you can see in the files (README, CLAUDE.md, config, code). Never guess. Never record passwords, keys or tokens.",
    "If a topic cannot be learned from the repo, add a short question to `missing` for the CEO instead.",
    "Do not repeat known items.",
    known.length ? `\nKnown items:\n${known.map((l) => `- ${l.text}`).join("\n")}` : "",
  ].join("\n");
  const r = await askJson<{ facts: { text: string; topic: string }[]; missing: string[] }>(prompt, STUDY_SCHEMA, cwd, { read: true, meta });
  if (!r) return null;
  const seen = new Set(known.map((l) => l.text.toLowerCase()));
  const saved: string[] = [];
  for (const f of (r.facts ?? []).slice(0, 8)) {
    const text = f.text?.trim().slice(0, 300);
    if (!text || !topics.includes(f.topic) || seen.has(text.toLowerCase()) || SECRET.some((x) => x.test(text))) continue;
    await projectCol(projectId).add({ text, kind: "fact", topic: f.topic, source: taskId, createdAt: now() });
    saved.push(text);
  }
  return { saved, missing: (r.missing ?? []).filter((m) => typeof m === "string" && m.trim()).slice(0, 6) };
}
