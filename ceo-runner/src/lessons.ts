/**
 * Agent cha shikne. Pratyek kaam sampla ki ("ajun badal" sangitla, approve, radd) tya sambhashanatun
 * kayamche niyam kadhto:
 *   - `ceoProjects/{id}/lessons` — tya project che (naav, rachna, tumhala kay avadta / nako);
 *   - `ceoLessons` — sagalya projects la lagu (kamachi padhat, bhasha, UI chi avad).
 * Pudhchya pratyek command la he niyam agent chya system prompt madhe jatat. Panel varun chukicha niyam kadhta yeto.
 */
import type { CollectionReference, DocumentReference, Query, QueryDocumentSnapshot } from "firebase-admin/firestore";

import { askJson } from "./claude.ts";
import { db, now } from "./firebase.ts";

export interface Lesson {
  id: string;
  text: string;
  scope: "project" | "global";
}

const MAX = 40;
const TOPICS = ["purpose", "users", "features", "code", "database", "deploy", "rules", "pending"];

/** Never store passwords / keys / tokens (same patterns as core/functions/src/ceo.ts). */
const SECRET = [
  /\b(pass(word|wd)?|pwd|secret|api[_ -]?key|token|private[_ -]?key|credential)s?\b\s*(is|=|:)/i,
  /\bAIza[\w-]{20,}/,
  /\bsk-[\w-]{16,}/,
  /\b(ghp|gho|ghs|github_pat)_\w{16,}/,
  /-----BEGIN [A-Z ]*KEY/,
  /\b[A-Za-z0-9+/_=-]{40,}\b/,
];

const projectCol = (projectId: string) => db.collection("ceoProjects").doc(projectId).collection("lessons");
const globalCol = () => db.collection("ceoLessons");

async function list(col: CollectionReference, scope: Lesson["scope"]): Promise<Lesson[]> {
  const snap = await col.orderBy("createdAt", "desc").limit(MAX).get();
  return snap.docs.map((d) => ({ id: d.id, text: String(d.get("text") ?? ""), scope })).filter((l) => l.text);
}

export async function lessonsFor(projectId: string | null): Promise<Lesson[]> {
  const [mine, all] = await Promise.all([projectId ? list(projectCol(projectId), "project") : [], list(globalCol(), "global")]);
  return [...mine, ...all];
}

/** Add a common rule once (matched by exact text) — used for rules the runner itself enforces. */
export async function ensureGlobalLesson(text: string) {
  const dup = await globalCol().where("text", "==", text).limit(1).get();
  if (dup.empty) await globalCol().add({ text, kind: "rule", topic: null, source: "runner", outcome: "approved", createdAt: now() });
}

/** System prompt cha bhag. */
export function lessonsPrompt(lessons: Lesson[]): string {
  if (!lessons.length) return "";
  const lines = (scope: Lesson["scope"]) => lessons.filter((l) => l.scope === scope).map((l) => `- ${l.text}`);
  return [
    "Lessons learned from the CEO's earlier feedback — follow them unless the new command says otherwise:",
    ...lines("project"),
    ...(lines("global").length ? ["(All projects:)", ...lines("global")] : []),
  ].join("\n");
}

// ── CEO's own notes ──────────────────────────────────────────────────
// "About you" / "About MultiSarv" (`ceoMemory`) and the per-project checklist the CEO set by hand
// (`ceoProjects/{id}/knowledge/{topic}`) are written on the "What Sarvi learned" page. Until now Sarvi never
// read them; now they go into every job's system prompt, newest first, within a fixed size.

const NOTES_MAX = 30;
/** Per section (checklist, about you, about company), so one long section cannot push the others out. */
const NOTES_CHARS = 2000;
const TOPIC_LABEL: Record<string, string> = {
  purpose: "Purpose",
  users: "Users",
  features: "Features",
  code: "Code structure",
  database: "Database",
  deploy: "Deploy",
  rules: "Rules",
  pending: "Pending work",
};

export interface CeoNotes {
  you: string[];
  company: string[];
  /** Checklist lines the CEO set by hand for this project. */
  checklist: string[];
}

const clean = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 300) : "");
const safe = (t: string) => !!t && !SECRET.some((x) => x.test(t));

/** Reads a collection; on any error logs it and gives nothing, so a missing note never stops the job. */
async function docs(q: Query, what: string): Promise<QueryDocumentSnapshot[]> {
  try {
    return (await q.get()).docs;
  } catch (e) {
    console.error(`${what}:`, (e as Error).message);
    return [];
  }
}

export async function notesFor(projectId: string | null): Promise<CeoNotes> {
  const [memory, knowledge] = await Promise.all([
    docs(db.collection("ceoMemory").orderBy("createdAt", "desc").limit(NOTES_MAX * 2), "ceoMemory"),
    projectId ? docs(db.collection("ceoProjects").doc(projectId).collection("knowledge"), "knowledge") : Promise.resolve([] as QueryDocumentSnapshot[]),
  ]);
  const about = (who: string) =>
    memory
      .filter((d) => d.get("about") === who)
      .map((d) => clean(d.get("text")))
      .filter(safe)
      .slice(0, NOTES_MAX);
  const order = Object.keys(TOPIC_LABEL);
  const checklist = knowledge
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
    .map((d) => {
      const parts = [
        clean(d.get("note")),
        clean(d.get("nextStep")) && `next step: ${clean(d.get("nextStep"))}`,
        clean(d.get("needs")) && `needs from CEO: ${clean(d.get("needs"))}`,
      ].filter(Boolean);
      const status = clean(d.get("status")) || "unknown";
      return `${TOPIC_LABEL[d.id] ?? d.id} (${status})${parts.length ? `: ${parts.join("; ")}` : ""}`;
    })
    .filter(safe);
  return { you: about("you"), company: about("company"), checklist };
}

/** System prompt cha bhag — empty when there are no notes. Each section stays under NOTES_CHARS so the prompt cannot grow without end. */
export function notesPrompt(n: CeoNotes): string {
  const blocks: string[] = [];
  const add = (title: string, lines: string[]) => {
    let left = NOTES_CHARS;
    const keep: string[] = [];
    for (const l of lines) {
      const line = `- ${l}`;
      if (line.length + 1 > left) break;
      keep.push(line);
      left -= line.length + 1;
    }
    if (keep.length) blocks.push(title, ...keep);
  };
  add("Notes the CEO wrote about the project (checklist, set by hand — trust these over your own guesses):", n.checklist);
  add("Notes about the CEO and how they like work done:", n.you);
  add("Notes about MultiSarv (the company) and how its projects relate:", n.company);
  return blocks.join("\n");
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
 */
export async function learn(task: DocumentReference, projectId: string | null, outcome: "changes" | "approved" | "rejected", cwd: string) {
  const events = await task.collection("events").orderBy("at", "asc").get();
  const talk = events.docs
    .map((d) => d.data())
    .filter((e) => (e.role === "you" || e.role === "ceo") && e.text)
    .map((e) => `${e.role === "you" ? "CEO (human)" : "Agent"}: ${String(e.text).slice(0, 1500)}`)
    .join("\n\n");
  if (!talk) return;
  const known = await lessonsFor(projectId);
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
  const r = await askJson<{ lessons: { text: string; scope: Lesson["scope"]; kind?: string; topic?: string }[] }>(prompt, SCHEMA, cwd);
  const seen = new Set(known.map((l) => l.text.toLowerCase()));
  for (const l of (r?.lessons ?? []).slice(0, 3)) {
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
