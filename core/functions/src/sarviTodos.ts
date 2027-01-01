/**
 * DEV-000265 (gap 7): Sarvi keeps a list of the open items from chat, as Claude keeps its Tasks list: things asked in
 * chat that are not a ticket and are not finished in one reply (a decision the owner still has to make, something
 * waiting on another person, an idea parked for later). Each has a state: waiting for you, waiting on someone else,
 * working, blocked or done. The list shows on the New chat screen (web and app), goes into the brief, and the owner
 * can close an item there with one tap. Only the owner's own latest message can add or change items.
 */
import { onCall } from "firebase-functions/v2/https";

import { db, fail, now, requireSarvi, str } from "./shared.js";

export type TodoState = "waitingYou" | "waitingOther" | "working" | "blocked" | "done";
const STATES: TodoState[] = ["waitingYou", "waitingOther", "working", "blocked", "done"];
const MAX_OPEN = 40;

export interface Todo {
  id: string;
  title: string;
  state: TodoState;
  note: string;
  chat: string | null;
  updatedAt: number;
}

const clean = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** Claude's reply → its TODO / TODO_SET / TODO_DONE lines and the reply without them. */
export function splitTodos(reply: string): { text: string; add: { title: string; state: TodoState; note: string }[]; set: { id: string; state: TodoState; note: string }[]; done: string[] } {
  const add: { title: string; state: TodoState; note: string }[] = [];
  const set: { id: string; state: TodoState; note: string }[] = [];
  const done: string[] = [];
  const text = reply
    .split("\n")
    .filter((line) => {
      const m = /^\s*[*_`]*(TODO|TODO_SET|TODO_DONE)[*_`]*\s*:\s*[*_`]*\s*(.*)$/.exec(line);
      if (!m) return true;
      const body = m[2].trim();
      if (m[1] === "TODO_DONE") {
        const id = /^[A-Za-z0-9]{6,40}/.exec(body)?.[0];
        if (id) done.push(id);
        return false;
      }
      try {
        const j = JSON.parse(body) as { id?: unknown; title?: unknown; state?: unknown; note?: unknown };
        const state = (STATES.includes(j.state as TodoState) ? j.state : "waitingYou") as TodoState;
        if (m[1] === "TODO" && clean(j.title, 140)) add.push({ title: clean(j.title, 140), state, note: clean(j.note, 300) });
        if (m[1] === "TODO_SET" && typeof j.id === "string") set.push({ id: j.id, state, note: clean(j.note, 300) });
      } catch {
        /* not a valid line: dropped */
      }
      return false;
    })
    .join("\n")
    .trim();
  return { text, add, set, done };
}

export async function todosOf(uid: string, withDone = false): Promise<Todo[]> {
  const snap = await db.collection("sarviTodos").where("uid", "==", uid).limit(200).get();
  return snap.docs
    .map((d) => ({
      id: d.id,
      title: String(d.get("title") ?? ""),
      state: (d.get("state") as TodoState) ?? "waitingYou",
      note: String(d.get("note") ?? ""),
      chat: (d.get("chat") as string | undefined) ?? null,
      updatedAt: (d.get("updatedAt")?.toMillis?.() as number | undefined) ?? 0,
    }))
    .filter((t) => withDone || t.state !== "done")
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

const STATE_TEXT: Record<TodoState, string> = { waitingYou: "waiting for you", waitingOther: "waiting on someone else", working: "working", blocked: "blocked", done: "done" };

/** The system prompt lines: how to keep the list, and the open items with their ids. */
export function todosPrompt(list: Todo[]): string {
  return [
    "OPEN ITEMS: like Claude's task list, keep the open items from chat that are not a ticket and are not finished in this reply: a decision the owner still has to make, something waiting on another person, an idea parked for later. Only from the owner's own latest message. To add one, end your reply with one line:",
    'TODO: {"title":"<short, in English>","state":"waitingYou|waitingOther|working|blocked","note":"<what it waits on, short>"}',
    'To change one: TODO_SET: {"id":"<id>","state":"...","note":"..."}. When the owner says it is done or dropped: TODO_DONE: <id>. Never add an item for a ticket (tickets have their own list), a reminder, a greeting or a plain question you answered. The app adds a one-line note for each change, so do not repeat it.',
    list.length ? `Open items (newest first):\n${list.slice(0, 20).map((t) => `- [${t.id}] ${t.title} (${STATE_TEXT[t.state]}${t.note ? `: ${t.note}` : ""})`).join("\n")}` : "No open items.",
  ].join("\n");
}

/** Saves what the owner's latest message asked for; returns the reply without the lines, plus one note per change. */
export async function applyTodos(uid: string, reply: string, chat: string | null): Promise<string> {
  const { text, add, set, done } = splitTodos(reply);
  if (!add.length && !set.length && !done.length) return text;
  const mine = await todosOf(uid, true);
  const lines: string[] = [];
  let open = mine.filter((t) => t.state !== "done").length;
  for (const a of add.slice(0, 5)) {
    if (open >= MAX_OPEN) {
      lines.push(`📋 Not added: ${MAX_OPEN} items are open already. Tell me which ones are done.`);
      break;
    }
    await db.collection("sarviTodos").add({ uid, title: a.title, state: a.state, note: a.note, chat, createdAt: now(), updatedAt: now() });
    open++;
    lines.push(`📋 Added to open items: ${a.title}`);
  }
  for (const s of set) {
    const t = mine.find((x) => x.id === s.id);
    if (!t) continue;
    await db.collection("sarviTodos").doc(t.id).update({ state: s.state, ...(s.note && { note: s.note }), updatedAt: now() });
    lines.push(`📋 ${t.title}: ${STATE_TEXT[s.state]}`);
  }
  for (const id of done) {
    const t = mine.find((x) => x.id === id && x.state !== "done");
    if (!t) continue;
    await db.collection("sarviTodos").doc(t.id).update({ state: "done", doneAt: now(), updatedAt: now() });
    lines.push(`📋 Done: ${t.title}`);
  }
  return [text, ...lines].filter(Boolean).join("\n");
}

/** The owner's open items (New chat screen, web and app). */
export const ceoTodos = onCall(async (req) => {
  const by = await requireSarvi(req);
  return { items: await todosOf(by.uid) };
});

/** The owner closes (or reopens) one of their own items with one tap. */
export const ceoTodoSet = onCall<{ id?: string; state?: string }>(async (req) => {
  const by = await requireSarvi(req);
  const id = str(req.data.id, "ceoBadAction", 6, 40);
  const state = req.data.state as TodoState;
  if (!STATES.includes(state)) fail("invalid-argument", "ceoBadAction");
  const ref = db.collection("sarviTodos").doc(id);
  const d = await ref.get();
  if (!d.exists || d.get("uid") !== by.uid) fail("not-found", "ceoBadAction");
  await ref.update({ state, updatedAt: now(), ...(state === "done" && { doneAt: now() }) });
  return { ok: true };
});
