/**
 * DEV-000265 (gap 8): topic chats with their own memory, as Claude has separate channels. The owner pins a chat as a
 * topic (it stays at the top of the chat list), and Sarvi keeps notes for that topic only (decisions, facts, what to
 * remember there), read with every reply in that chat. The owner's global rules (RULES) still hold everywhere.
 */
import { onCall } from "firebase-functions/v2/https";

import { db, fail, now, requireSarvi, str } from "./shared.js";

const MAX_NOTES = 30;

export interface TopicInfo {
  topic: boolean;
  notes: string[];
}

/** Claude's reply → its NOTE / UNNOTE lines and the reply without them. */
export function splitNotes(reply: string): { text: string; add: string[]; drop: number[] } {
  const add: string[] = [];
  const drop: number[] = [];
  const text = reply
    .split("\n")
    .filter((line) => {
      const m = /^\s*[*_`]*(NOTE|UNNOTE)[*_`]*\s*:\s*[*_`]*\s*(.*)$/.exec(line);
      if (!m) return true;
      const body = m[2].replace(/\s+/g, " ").trim();
      if (m[1] === "NOTE" && body) add.push(body.slice(0, 300));
      if (m[1] === "UNNOTE" && /^\d+$/.test(body)) drop.push(Number(body));
      return false;
    })
    .join("\n")
    .trim();
  return { text, add, drop };
}

/** The system prompt lines for this chat: its topic and its own notes, and how to keep them. */
export function topicPrompt(info: TopicInfo | null): string {
  if (!info) return "";
  return [
    info.topic ? "THIS CHAT is a topic the owner pinned: keep to its subject, and use its notes below as your memory for it." : "THIS CHAT's notes (its own memory):",
    'When the owner asks you to remember something for this chat or topic only, or a decision is made here that later replies must follow, end your reply with one line: NOTE: <the fact, short, in English>. When the owner says a note is wrong or no longer holds: UNNOTE: <its number>. The app confirms in one line, so do not repeat it. Rules for everywhere stay REMEMBER lines.',
    info.notes.length ? `Notes of this chat:\n${info.notes.map((n, i) => `${i + 1}. ${n}`).join("\n")}` : "No notes for this chat yet.",
  ].join("\n");
}

export async function topicOf(talkDoc: string): Promise<TopicInfo> {
  const d = await db.collection("ceoDiscuss").doc(talkDoc).get();
  return { topic: d.get("topic") === true, notes: ((d.get("notes") as string[] | undefined) ?? []).filter((x) => typeof x === "string") };
}

/** Saves the notes the reply added or dropped; returns the reply without those lines, plus one line per change. */
export async function applyNotes(talkDoc: string, reply: string): Promise<string> {
  const { text, add, drop } = splitNotes(reply);
  if (!add.length && !drop.length) return text;
  const ref = db.collection("ceoDiscuss").doc(talkDoc);
  const lines: string[] = [];
  await db.runTransaction(async (tx) => {
    const d = await tx.get(ref);
    let notes = ((d.get("notes") as string[] | undefined) ?? []).slice();
    const gone = new Set(drop.filter((n) => n >= 1 && n <= notes.length).map((n) => n - 1));
    for (const i of [...gone].sort((a, b) => a - b)) lines.push(`📝 Note removed: ${notes[i]}`);
    notes = notes.filter((_, i) => !gone.has(i));
    for (const n of add) {
      if (notes.length >= MAX_NOTES) {
        lines.push(`📝 Not saved: this chat has ${MAX_NOTES} notes already. Tell me which one to remove.`);
        break;
      }
      if (!notes.includes(n)) {
        notes.push(n);
        lines.push(`📝 Noted for this chat: ${n}`);
      }
    }
    tx.set(ref, { notes, updatedAt: now() }, { merge: true });
  });
  return [text, ...lines].filter(Boolean).join("\n");
}

/** Pin a chat as a topic (top of the list) or unpin it. Owner only. */
export const ceoDiscussTopic = onCall<{ chatId?: string; topic?: boolean }>(async (req) => {
  const by = await requireSarvi(req);
  const chatId = str(req.data.chatId, "ceoBadAction", 8, 64);
  if (!/^[A-Za-z0-9-]+$/.test(chatId)) fail("invalid-argument", "ceoBadAction");
  const ref = db.collection("ceoDiscuss").doc(`${by.uid}_${chatId}`);
  const d = await ref.get();
  if (!d.exists || d.get("uid") !== by.uid) fail("not-found", "ceoBadAction");
  await ref.set({ topic: req.data.topic === true, topicAt: now() }, { merge: true });
  return { ok: true };
});
