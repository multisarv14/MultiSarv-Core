/**
 * DEV-000239: the changes the owner confirms in Sarvi chat (comment, assign, status). Each one runs the EXISTING ticket
 * callable as the owner, so the ticket page's permissions and status flow apply. The pure rules are in chatActions.ts.
 */
import { logger } from "firebase-functions";
import type { CallableRequest } from "firebase-functions/v2/https";

import { answerIn, sarviBlock, sarviEffect, statusText, type ChatAction } from "./chatActions.js";
import { redact } from "./claudeCode.js";
import { holdPlan } from "./ticketHold.js";
import { addTicketComment, assignTicket, CEO_UID, devVisible, setTicketStatus } from "./tickets.js";
import { audit, claimsFor, db, hasModule, now, type AdminDoc } from "./shared.js";

export interface Ctx {
  uid: string;
  me: AdminDoc;
}

/** A callable request as if `ctx.uid` had called it from the app (same claims a real sign-in has). */
export function asUser<T>(ctx: Ctx, data: T): CallableRequest<T> {
  return { auth: { uid: ctx.uid, token: claimsFor(ctx.me.role) as never, rawToken: "" }, data, rawRequest: {} as never, acceptsStreaming: false };
}

/** The reply; `pending` = it is a question, and this change waits for the owner's yes. */
export interface Reply {
  text: string;
  pending?: { action: ChatAction; summary: string };
}

const PENDING_MS = 15 * 60_000;
const pendingOf = (uid: string) => db.collection("sarviChatPending").doc(uid);
const why = (err: unknown) => redact(String((err as Error)?.message ?? err));

/** "me" / "sarvi" / "none" / a name or uid → assignee uid (null = unassign). */
async function whoIs(ctx: Ctx, v: string): Promise<string | null> {
  const low = v.toLowerCase();
  if (["none", "nobody", "unassigned"].includes(low)) return null;
  if (low === "me" || low === "myself" || v === ctx.uid) return ctx.uid;
  if (low === "sarvi" || low === "ceo" || v === CEO_UID) return CEO_UID;
  const admins = (await db.collection("admins").where("active", "==", true).get()).docs;
  const exact = admins.filter((d) => d.id === v || String(d.get("name") ?? "").toLowerCase() === low);
  const hits = exact.length ? exact : admins.filter((d) => String(d.get("name") ?? "").toLowerCase().includes(low));
  if (hits.length === 1) return hits[0].id;
  throw new Error(hits.length ? `Several people match "${v}": ${hits.map((d) => d.get("name")).join(", ")}.` : `Nobody is named "${v}".`);
}

/** What the change would do, read from the ticket as it is now. Throws (with a plain reason) if chat may not do it. */
async function planOf(ctx: Ctx, action: ChatAction) {
  const snap = await db.collection("tickets").doc(action.id).get();
  const t = snap.data();
  if (!t || !hasModule(ctx.me, t.kind === "client" ? "clientTickets" : "devTickets", "view") || !devVisible(ctx.uid, ctx.me, t)) throw new Error(`${action.id} was not found, or you have no access to it.`);
  const holder = t.assignedTo as { uid?: string; name?: string } | null;
  const onSarvi = holder?.uid === CEO_UID;
  const task = onSarvi && typeof t.ceoTaskId === "string" ? ((await db.collection("ceoTasks").doc(t.ceoTaskId).get()).data() ?? null) : null;
  const to = action.type === "assign" ? await whoIs(ctx, action.assignee) : null;
  const blocked = sarviBlock(action, {
    onSarvi,
    status: String(t.status),
    toSarvi: to === CEO_UID,
    hasTask: !!task,
    queued: Array.isArray(t.ceoQueued) && t.ceoQueued.length > 0,
  });
  if (blocked) throw new Error(blocked);
  const ticket = `${action.id} "${String(t.title ?? "")}"`;
  let summary: string;
  if (action.type === "comment") {
    // The ticket page's own rule: the assignee's comment on an Open ticket starts it.
    const starts = t.status === "open" && holder?.uid === ctx.uid;
    summary = `Add this comment to ${ticket}${starts ? " (this also moves it from Open to Working)" : ""}:\n"${action.text}"`;
  } else if (action.type === "assign") {
    const name = to ? String((await db.collection("admins").doc(to).get()).get("name") ?? to) : "nobody";
    summary = `Assign ${ticket} to ${name} (now: ${holder?.name ?? "Unassigned"}).`;
  } else {
    const next = statusText({ status: action.status, holdReason: action.holdReason });
    summary = `Change ${ticket} from ${statusText(t)} to ${next}${action.cancel ? " (cancel: closes it without going Live)" : ""}.`;
  }
  const effect = onSarvi ? sarviEffect(action, holdPlan(task), task?.status === "approved") : null;
  return { summary: effect ? `${summary}\n${effect}` : summary, to };
}

async function runAction(ctx: Ctx, action: ChatAction, to: string | null) {
  const { id } = action;
  let what: string;
  if (action.type === "comment") {
    await addTicketComment.run(asUser(ctx, { id, text: `${action.text}\n\n— added by Sarvi on behalf of ${ctx.me.name} (from chat)` }));
    what = "added a comment";
  } else if (action.type === "assign") {
    await assignTicket.run(asUser(ctx, { id, assignee: to }));
    what = "changed the assignee";
  } else {
    await setTicketStatus.run(asUser(ctx, { id, status: action.status, holdReason: action.holdReason, cancel: action.cancel === true }));
    what = `changed the status to ${statusText({ status: action.status, holdReason: action.holdReason })}`;
  }
  // The change is made: a failed history line or audit entry must not be reported as a failed change.
  await Promise.all([
    action.type === "comment"
      ? null
      : db.collection("tickets").doc(id).collection("comments").add({ type: "comment", text: `Sarvi on behalf of ${ctx.me.name}: ${what} (from chat).`, mentions: [], by: { uid: CEO_UID, name: "Sarvi", email: "" }, at: now() }),
    audit({ uid: ctx.uid, me: ctx.me }, `sarviChat.${action.type}`, { uid: id }, action),
  ]).catch((err) => logger.warn("sarvi chat record failed", { id, error: why(err) }));
  return `Done: ${id} — ${what}.`;
}

/** The question for a proposed change — written here, not by Claude, so it says exactly what a yes will do. */
export async function propose(ctx: Ctx, action: ChatAction): Promise<Reply> {
  try {
    const { summary } = await planOf(ctx, action);
    return { text: `Please confirm:\n${summary}\nReply "yes" (हो) to do it, or "no".`, pending: { action, summary } };
  } catch (err) {
    return { text: `${why(err)}\nNothing was changed.` };
  }
}

/** Posts the reply; a question is remembered with the id of the message that asked it. */
export async function send(uid: string, reply: Reply, say: (text: string) => Promise<string>) {
  const questionId = await say(reply.text);
  if (reply.pending) await pendingOf(uid).set({ ...reply.pending, questionId, at: Date.now() });
}

/**
 * The owner's yes / no to the question just asked. Counts only when the message right before it IS that question
 * (so a yes cannot land on an older or unseen one). null = not an answer to a pending change.
 */
export async function confirmation(ctx: Ctx, chatId: string, message: FirebaseFirestore.DocumentSnapshot): Promise<string | null> {
  const answer = answerIn(String(message.get("text") ?? ""));
  if (!answer || message.get("attachment") || message.get("forwarded") === true) return null;
  const ref = pendingOf(ctx.uid);
  const before = await db.collection("chats").doc(chatId).collection("messages").where("at", "<", message.get("at")).orderBy("at", "desc").limit(1).get();
  // Taken once: read and delete together.
  const p = await db.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data() as { action: ChatAction; summary: string; questionId: string; at: number } | undefined;
    if (!d || before.docs[0]?.id !== d.questionId || Date.now() - d.at > PENDING_MS) return null;
    tx.delete(ref);
    return d;
  });
  if (!p) return null;
  if (answer === "no") return "Cancelled. Nothing was changed.";
  try {
    const plan = await planOf(ctx, p.action);
    if (plan.summary !== p.summary) return "The ticket changed after I asked, so I did nothing. Please ask me again.";
    return await runAction(ctx, p.action, plan.to);
  } catch (err) {
    logger.warn("sarvi chat change failed", { id: p.action.id, error: why(err) });
    // The callables answer with i18n keys (`core.err.x`) — never show a raw key in chat.
    return `I could not do it: ${why(err).replace(/^core\.err\./, "the app refused it — ")}. Nothing was changed.`;
  }
}
