/**
 * Agent cha shikne. Pratyek kaam sampla ki ("ajun badal" sangitla, approve, radd) tya sambhashanatun
 * kayamche niyam kadhto:
 *   - `ceoProjects/{id}/lessons` — tya project che (naav, rachna, tumhala kay avadta / nako);
 *   - `ceoLessons` — sagalya projects la lagu (kamachi padhat, bhasha, UI chi avad).
 * Pudhchya pratyek command la he niyam agent chya system prompt madhe jatat. Panel varun chukicha niyam kadhta yeto.
 */
import type { CollectionReference, DocumentReference } from "firebase-admin/firestore";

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
