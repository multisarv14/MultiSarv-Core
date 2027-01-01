/**
 * DEV-000265 (gap 6): documents and pages, as Claude makes Docs and pages. When the owner asks for a document
 * (plan, notes, report, letter…) or a page (a small HTML page to look at), Sarvi writes it in a block:
 *
 *   DOC: <title>            PAGE: <title>
 *   <markdown body>         <one HTML document>
 *   ENDDOC                  ENDPAGE
 *
 * The app saves it in `sarviDocs/{id}` (owner only; the same title in the same chat updates it and keeps the older
 * text as a version) and puts one tappable line in the reply in its place: "📄 <title>" opens it in the app.
 */
import { onCall } from "firebase-functions/v2/https";

import { db, fail, now, requireSarvi, str } from "./shared.js";

const docs = db.collection("sarviDocs");
const MAX_BODY = 200_000;
const MAX_VERSIONS = 10;
/** Bodies of this chat's documents Sarvi reads with each reply (newest first), and how much of each. */
const PROMPT_DOCS = 3;
const PROMPT_BODY = 6_000;

export type DocKind = "doc" | "page";
export interface DocBlock {
  kind: DocKind;
  title: string;
  body: string;
}
export interface DocInfo {
  id: string;
  kind: DocKind;
  title: string;
  body: string;
  chat: string;
  updatedAt: number;
}

const BLOCK = /^[ \t]*[*_`]*(DOC|PAGE)[*_`]*[ \t]*:[ \t]*(.+?)[ \t]*\n([\s\S]*?)^[ \t]*[*_`]*END\1[*_`]*[ \t]*$/gm;

/** A title that fits a list line and a file name. */
function cleanTitle(v: string): string {
  return v.replace(/[*_`#]+/g, "").replace(/[\\/\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || "Untitled";
}

/** Drops a ``` fence the model may put around the whole body. */
function unfence(body: string): string {
  const m = /^\s*```[\w-]*\n([\s\S]*?)\n```\s*$/.exec(body);
  return (m ? m[1] : body).replace(/^\n+|\s+$/g, "");
}

/** Claude's reply → its DOC / PAGE blocks and the reply with a marker `\u0000DOCn\u0000` in place of each. */
export function splitDocs(reply: string): { text: string; blocks: DocBlock[] } {
  const blocks: DocBlock[] = [];
  const text = reply.replace(BLOCK, (_all, kind: string, title: string, body: string) => {
    const b = unfence(body);
    if (!b) return "";
    blocks.push({ kind: kind === "PAGE" ? "page" : "doc", title: cleanTitle(title), body: b.slice(0, MAX_BODY) });
    return `\u0000DOC${blocks.length - 1}\u0000`;
  });
  return { text, blocks };
}

/** What the reply shows in place of a saved block: one in-app link. */
export function docLine(kind: DocKind, title: string, id: string, updated: boolean): string {
  return `${kind === "page" ? "🌐" : "📄"} [${title.replace(/[[\]]/g, "")}](/ceo?doc=${id})${updated ? " (updated)" : ""}`;
}

/** The system prompt lines: how to make a document or page, and this chat's documents so Sarvi can change them. */
export function docsPrompt(list: DocInfo[] | null): string {
  if (!list) return "";
  const lines = [
    "DOCUMENTS AND PAGES: when the owner asks for a document (a plan, notes, a report, a letter, a list to keep) or something long they will come back to, write it as a document, not in the chat: a line DOC: <title>, then the whole document in markdown, then a line ENDDOC. When they ask for a page to look at (a small web page, a mockup, a one-page design), write PAGE: <title>, then one complete HTML document with its CSS inline (no outside scripts or fonts), then ENDPAGE. The app saves it and shows one tappable line in its place, so around it write only one or two plain sentences (what it is, what to check). To change a document, write it again whole with the same title. Make one only when asked or when the answer is long enough to keep; a short answer stays in the chat. Never put passwords, keys or card numbers in one.",
  ];
  const here = list.filter((d) => d.chat);
  if (here.length) {
    lines.push("Documents in this chat (newest first):");
    for (const [i, d] of here.entries()) {
      const head = `- ${d.kind === "page" ? "PAGE" : "DOC"}: ${d.title}`;
      if (i >= PROMPT_DOCS) lines.push(head);
      else lines.push(`${head}\n${d.body.length > PROMPT_BODY ? `${d.body.slice(0, PROMPT_BODY)}\n…(cut)` : d.body}\n(end of ${d.title})`);
    }
  }
  return lines.join("\n");
}

/** This chat's documents, newest first. */
export async function docsOf(uid: string, chat: string): Promise<DocInfo[]> {
  const snap = await docs.where("uid", "==", uid).where("chat", "==", chat).limit(50).get();
  return snap.docs
    .map((d) => ({ id: d.id, kind: (d.get("kind") === "page" ? "page" : "doc") as DocKind, title: String(d.get("title") ?? ""), body: String(d.get("body") ?? ""), chat, updatedAt: d.get("updatedAt")?.toMillis?.() ?? 0 }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Saves the blocks of the reply (same title in the same chat → a new version) and puts a link line in each place. */
export async function applyDocs(uid: string, chat: string, reply: string): Promise<string> {
  const { text, blocks } = splitDocs(reply);
  if (!blocks.length) return reply;
  const lines: string[] = [];
  for (const b of blocks) {
    const same = await docs.where("uid", "==", uid).where("chat", "==", chat).where("title", "==", b.title).limit(1).get();
    if (same.empty) {
      const ref = docs.doc();
      await ref.set({ uid, chat, kind: b.kind, title: b.title, body: b.body, versions: [], createdAt: now(), updatedAt: now() });
      lines.push(docLine(b.kind, b.title, ref.id, false));
      continue;
    }
    const ref = same.docs[0].ref;
    await db.runTransaction(async (tx) => {
      const d = await tx.get(ref);
      const old = { body: String(d.get("body") ?? ""), at: d.get("updatedAt") ?? now() };
      const versions = [...((d.get("versions") as unknown[] | undefined) ?? []), old].slice(-MAX_VERSIONS);
      tx.set(ref, { kind: b.kind, body: b.body, versions, updatedAt: now() }, { merge: true });
    });
    lines.push(docLine(b.kind, b.title, ref.id, true));
  }
  return text.replace(/\u0000DOC(\d+)\u0000/g, (_m, n: string) => lines[Number(n)] ?? "").replace(/\n{3,}/g, "\n\n").trim();
}

/** While the reply is being written: the marker lines are hidden, the document shows as it is written. */
export const DOC_MARKS = /^[ \t]*[*_`]*(DOC|PAGE|ENDDOC|ENDPAGE)[*_`]*[ \t]*(:.*)?$/gm;

/** Opens one document or page. Owner only. */
export const ceoDoc = onCall<{ id?: string; version?: number }>(async (req) => {
  const by = await requireSarvi(req);
  const id = str(req.data.id, "ceoBadAction", 8, 64);
  if (!/^[A-Za-z0-9]+$/.test(id)) fail("invalid-argument", "ceoBadAction");
  const d = await docs.doc(id).get();
  if (!d.exists || d.get("uid") !== by.uid) fail("not-found", "ceoBadAction");
  const versions = (d.get("versions") as { body?: string; at?: { toMillis?: () => number } }[] | undefined) ?? [];
  const v = typeof req.data.version === "number" ? versions[req.data.version] : undefined;
  return {
    id: d.id,
    kind: d.get("kind") === "page" ? "page" : "doc",
    title: String(d.get("title") ?? ""),
    body: String(v?.body ?? d.get("body") ?? ""),
    updatedAt: (v?.at ?? d.get("updatedAt"))?.toMillis?.() ?? 0,
    versions: versions.length,
    version: v ? req.data.version : null,
  };
});

/** The owner's documents and pages, newest first (for the Documents list). */
export const ceoDocs = onCall(async (req) => {
  const by = await requireSarvi(req);
  const snap = await docs.where("uid", "==", by.uid).limit(200).get();
  return {
    docs: snap.docs
      .map((d) => ({ id: d.id, kind: d.get("kind") === "page" ? "page" : "doc", title: String(d.get("title") ?? ""), chat: String(d.get("chat") ?? ""), updatedAt: d.get("updatedAt")?.toMillis?.() ?? 0 }))
      .sort((a, b) => b.updatedAt - a.updatedAt),
  };
});
