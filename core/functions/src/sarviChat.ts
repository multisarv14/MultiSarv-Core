/**
 * Sarvi in Core Chat (DEV-000183) — the owner talks to Sarvi like a chief of staff and Sarvi does the work itself.
 *
 * Sarvi is a virtual 1:1 chat partner (`ceo-agent`, see chat.ts). Every message a user sends in `{uid}__ceo-agent`
 * triggers `onSarviChatMessage`: Claude (Messages API, tool use) reads the message and calls tools. Each tool runs
 * the EXISTING ticket callables as the chatting user (`callable.run` with that user's uid + claims), so Module
 * Access, Project Access (DEV-167) and the status flow (DEV-182) are enforced exactly as on the Tickets pages.
 * Risky steps are gated in code (`gate`): they never run in the same turn they were first asked for.
 * Web and the Android app share this — both only show the chat messages.
 */
import { logger } from "firebase-functions";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import type { CallableRequest } from "firebase-functions/v2/https";

import { sarviReply, chatIdOf } from "./chat.js";
import { isClearNo, isClearYes } from "./chatConfirm.js";
import { readClaudeKey } from "./ceoKey.js";
import { listProjects, MULTISARV_ID } from "./projects.js";
import { manual, stepsFor, ticketMakeLive } from "./ticketRelease.js";
import { addTicketComment, assignTicket, CEO_UID, ceoTaskOf, devVisible, isSarviTicket, listDevTickets, raiseTicket, setTicketStatus, updateTicket } from "./tickets.js";
import { audit, claimsFor, db, hasModule, hasSarvi, isMaster, isSuperRole, loadAdmin, now, projectAllowed, type AdminDoc } from "./shared.js";

const MODEL = "claude-sonnet-5-5";
const MAX_ROUNDS = 8;
const HISTORY = 10;
const PENDING_MS = 15 * 60_000;

// ── Labels (same words as the Tickets pages) ─────────────────────────

const STATUS_LABEL: Record<string, string> = {
  open: "Open",
  inProcess: "Working",
  uat: "Testing",
  readyForApproval: "Review",
  approved: "Approved",
  live: "Live",
  closed: "Closed",
  hold: "Hold",
};
const HOLD_LABEL: Record<string, string> = { fixError: "Fix error", liveFailed: "Live failed", waitingYou: "Waiting for you" };
const statusText = (t: { status?: unknown; holdReason?: unknown }) =>
  t.status === "hold" ? `Hold - ${HOLD_LABEL[String(t.holdReason)] ?? "Waiting for you"}` : (STATUS_LABEL[String(t.status)] ?? String(t.status ?? ""));
const ist = (ms: number | null | undefined) =>
  ms ? new Date(ms).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" }) : null;
const ms = (v: unknown) => (v && typeof (v as { toMillis?: () => number }).toMillis === "function" ? (v as { toMillis: () => number }).toMillis() : null);

// ── Context + calling the existing callables as the user ─────────────

interface Ctx {
  uid: string;
  me: AdminDoc;
  messageId: string;
  /** DEV-000230: a release question a tool wants sent to the owner as it is. */
  ask?: { text: string; release: Release };
}

/** A callable request as if `ctx.uid` had called it from the app (same claims a real sign-in has). */
function asUser<T>(ctx: Ctx, data: T): CallableRequest<T> {
  return { auth: { uid: ctx.uid, token: claimsFor(ctx.me.role) as never, rawToken: "" }, data, rawRequest: {} as never, acceptsStreaming: false };
}

type Row = Record<string, unknown> & { id: string; kind?: string; title?: string; status?: string; holdReason?: string; projectId?: string; priority?: string; assignedTo?: { uid: string; name: string } | null; createdAt?: number | null; updatedAt?: number | null };

const listFor = async (ctx: Ctx, kind: "dev" | "client") => ((await listDevTickets.run(asUser(ctx, { kind }))) as Row[]);

const brief = (t: Row) => ({
  id: t.id,
  title: t.title,
  status: statusText(t),
  priority: t.priority ?? "medium",
  project: t.projectId,
  assignee: t.assignedTo?.name ?? "Unassigned",
  updated: ist(t.updatedAt),
});

/** "me" / "sarvi" / "none" / a name or uid → assignee uid (null = unassign). */
async function whoIs(ctx: Ctx, v: unknown): Promise<string | null> {
  const s = String(v ?? "").trim();
  const low = s.toLowerCase();
  if (!s || ["none", "nobody", "unassigned"].includes(low)) return null;
  if (low === "me" || low === "myself" || s === ctx.uid) return ctx.uid;
  if (low === "sarvi" || low === "ceo" || s === CEO_UID) return CEO_UID;
  const admins = (await db.collection("admins").where("active", "==", true).get()).docs;
  const exact = admins.filter((d) => d.id === s || String(d.get("name") ?? "").toLowerCase() === low);
  const hits = exact.length ? exact : admins.filter((d) => String(d.get("name") ?? "").toLowerCase().includes(low));
  if (hits.length === 1) return hits[0].id;
  throw new Error(hits.length ? `Several people match "${s}": ${hits.map((d) => d.get("name")).join(", ")}. Ask which one.` : `Nobody is named "${s}".`);
}

/** The ticket's own audit line: who asked, when (the timestamp is the comment time). */
const onBehalf = (ticketId: string, ctx: Ctx, what: string) =>
  db
    .collection("tickets")
    .doc(ticketId)
    .collection("comments")
    .add({ type: "comment", text: `Sarvi on behalf of ${ctx.me.name}: ${what} (from chat).`, mentions: [], by: { uid: CEO_UID, name: "Sarvi", email: "" }, at: now() });

const record = (ctx: Ctx, tool: string, ticketId: string, extra: object = {}) =>
  audit({ uid: ctx.uid, me: ctx.me }, `sarviChat.${tool}`, { uid: ticketId }, extra).catch((err) => logger.warn("sarvi chat audit failed", { err }));

// ── Confirmation gate (risky steps) ──────────────────────────────────

const sigOf = (tool: string, input: Record<string, unknown>) =>
  `${tool}:${JSON.stringify(Object.fromEntries(Object.entries(input).sort(([a], [b]) => a.localeCompare(b))))}`;

/**
 * A risky call runs only if the SAME call was asked for in an EARLIER owner message (and that one was answered
 * with a question). The model cannot confirm for the owner inside one turn. Returns a refusal text, or null = go.
 */
async function gate(ctx: Ctx, tool: string, input: Record<string, unknown>, what: string): Promise<string | null> {
  const ref = db.collection("sarviChatPending").doc(ctx.uid);
  const p = (await ref.get()).data();
  const sig = sigOf(tool, input);
  if (p && p.sig === sig && p.messageId !== ctx.messageId && Date.now() - Number(p.at) < PENDING_MS) {
    await ref.delete();
    return null;
  }
  await ref.set({ sig, tool, what, messageId: ctx.messageId, at: Date.now() });
  return `NOT DONE — confirmation needed: ${what}. Ask the owner one clear yes/no question in chat saying exactly what will happen. Run it only after the owner clearly says yes in their NEXT message, by calling this tool again with the same arguments.`;
}

// ── Make Live ────────────────────────────────────────────────────────

/*
 * DEV-000230: "live कर" = the ticket page's Make Live (approve first if needed, merge, deploy, website, APK).
 * The model can only ASK: the question (the list of tickets first) is written here and sent as is, and the owner's
 * next message is read by code (`answerRelease`). Only a clear yes releases; anything else cancels. Manual steps may
 * be irreversible (code cannot tell which), so they get a second, separate yes.
 *
 * Earlier attempt (checked for this ticket): b024416, reverted 8 minutes later by 488a732 "at the owner's request".
 * No technical cause is recorded. Both commits are only on branch `claude/sarvi-chat-make-live`, not on main. There
 * the model judged the owner's yes; here code does.
 */

/** A release question waiting for the owner's next message. `stage` 2 = the manual steps. */
interface Release {
  id: string;
  stage: 1 | 2;
  sig: string;
}

const RELEASE_TOOL = "make_live";
const RELEASE_ERRORS: Record<string, string> = {
  ceoBusy: "Sarvi is already working on this task.",
  ceoDeployBusy: "Another release of this project is running.",
  ceoKeyMissing: "The Claude key is not set on the Sarvi page.",
  ceoCloudDispatch: "The cloud job could not be started (check the GitHub token in Settings → Integrations).",
};

/** Everything checked, and everything the release would ship. Throws the reason it cannot run. */
async function releasePlan(ctx: Ctx, id: string) {
  const t = (await db.collection("tickets").doc(id).get()).data();
  if (!t || !devVisible(ctx.uid, ctx.me, t)) throw new Error("Ticket not found, or you have no access to it.");
  if (isSarviTicket(t) ? !isMaster(ctx.me) : !isSuperRole(ctx.me)) throw new Error(isSarviTicket(t) ? "Only Master can make Sarvi's work live." : "Only a super admin can make a ticket live.");
  if (t.makeLiveRunning === true) throw new Error(`Make Live is already running for ${id}. It is not Live yet.`);
  if (t.status !== "readyForApproval" && t.status !== "approved") throw new Error(`${id} is ${statusText(t)}. Only a ticket in Review or Approved can be made live.`);

  const found = await ceoTaskOf(t);
  const task = found ? ((await db.collection("ceoTasks").doc(found.id).get()).data() ?? {}) : null;
  const list = [`${id} ${String(t.title ?? "")}`];
  let steps: string[] = [];
  if (task) {
    const ready = task.status === "preview" || task.status === "approved" || (task.status === "failed" && t.status === "approved");
    if (!ready || task.pending || task.needsRunner === true) throw new Error(`Sarvi's task for ${id} is not ready to be released (${String(task.status)}). Check the ticket, then try again.`);
    if (t.status === "readyForApproval" && t.assignedTo?.uid === CEO_UID && !t.uat) throw new Error(`${id} has no preview or report yet. Approve it on the ticket page first.`);
    const pid = String(task.projectId ?? "");
    const inProject = await db.collection("ceoTasks").where("projectId", "==", pid).where("status", "in", ["approved", "deployed", "deploying", "releasing"]).get();
    // While a release runs, what this one would ship can still change — ask only when it is settled.
    if (inProject.docs.some((d) => d.get("status") === "deploying" || d.get("status") === "releasing")) throw new Error("A release of this project is running now. Ask again when it has finished.");
    steps = await stepsFor(pid, task.status === "approved" ? [] : manual(task.manualSteps));
    // One release ships everything waiting in the project: approved tickets (not on Hold), and merged ones whose website is not live.
    for (const d of inProject.docs) {
      if (d.id === found!.id || (d.get("status") === "deployed" && d.get("webPending") !== true)) continue;
      const tid = String(d.get("ticketId") ?? "");
      const other = tid ? (await db.collection("tickets").doc(tid).get()).data() : undefined;
      if (d.get("status") === "approved" && other?.status === "hold") continue;
      list.push(tid ? `${tid} ${String(other?.title ?? "")}` : `Sarvi task ${d.id} (no ticket)`);
    }
  }
  return { status: String(t.status), hasTask: !!task, list, steps, sig: JSON.stringify([list, steps]) };
}

type Plan = Awaited<ReturnType<typeof releasePlan>>;

/** The question, written by code so the list and the steps are never shortened. */
function releaseQuestion(plan: Plan, id: string, stage: 1 | 2): { text: string; release: Release } {
  const lines =
    stage === 2
      ? ["These manual steps may be irreversible (data change, migration, setup):", ...plan.steps.map((x) => `- ${x}`), "", `Second question: are they all right to go ahead with for ${id}?`]
      : plan.hasTask
        ? [
            "Tickets that will be released:",
            ...plan.list.map((x, i) => `${i + 1}. ${x}`),
            "",
            "This merges, deploys the backend, releases the website, and builds the APK if the app changed.",
            ...(plan.steps.length ? [`There are ${plan.steps.length} manual step(s); I will ask about them separately.`] : []),
            `Release for ${id}?`,
          ]
        : [`1. ${plan.list[0]}`, "", "It has no Sarvi task, so NOTHING is merged or deployed. Only the status changes to Live.", `Mark ${id} Live?`];
  return { text: [...lines, "Reply yes / no (हो / नाही). Anything else cancels."].join("\n"), release: { id, stage, sig: plan.sig } };
}

/** The only place the chat releases — reached from a clear yes, never from a model tool call. */
async function release(ctx: Ctx, id: string, plan: Plan): Promise<string> {
  if (plan.status === "readyForApproval") {
    await setTicketStatus.run(asUser(ctx, { id, status: "approved" }));
    await onBehalf(id, ctx, "approved the ticket");
  }
  const r = (await ticketMakeLive.run(asUser(ctx, { id, apk: "now", confirmSteps: plan.steps.length > 0 }))) as { ok: boolean };
  if (!r.ok) return `Not released: new manual steps appeared. ${id} is Approved and nothing was deployed. Ask me again.`;
  await onBehalf(id, ctx, plan.hasTask ? "started Make Live" : "marked the ticket Live");
  await record(ctx, "make_live", id);
  return plan.hasTask
    ? `Make Live started for ${id}. It is NOT live yet; the ticket shows Live when done, or the reason if a step fails.`
    : `${id} is marked Live. Nothing was merged or deployed.`;
}

/** Takes the waiting release question, if any: one reply uses it up, whatever the reply says. */
async function takeRelease(uid: string): Promise<(Release & { at: number }) | null> {
  const ref = db.collection("sarviChatPending").doc(uid);
  return db.runTransaction(async (tx) => {
    const p = (await tx.get(ref)).data();
    if (!p || p.tool !== RELEASE_TOOL) return null;
    tx.delete(ref);
    return p as Release & { at: number };
  });
}

/**
 * The owner's reply to a release question, decided by code. `done` = that is the whole answer; otherwise the release
 * is cancelled and the message is read as usual. `sentAt`: a message sent before the question cannot answer it.
 */
async function answerRelease(ctx: Ctx, p: Release & { at: number }, text: string, sentAt: number): Promise<{ done: boolean; text: string; release?: Release }> {
  const cancelled = `Cancelled — ${p.id} was not released.`;
  if (sentAt <= p.at || Date.now() - p.at >= PENDING_MS || !isClearYes(text, p.id)) return { done: isClearNo(text), text: cancelled };
  try {
    const plan = await releasePlan(ctx, p.id);
    if (plan.sig !== p.sig) {
      const q = releaseQuestion(plan, p.id, 1);
      return { done: true, text: `The release list changed, so nothing was released yet.\n\n${q.text}`, release: q.release };
    }
    if (p.stage === 1 && plan.steps.length) return { done: true, ...releaseQuestion(plan, p.id, 2) };
    return { done: true, text: await release(ctx, p.id, plan) };
  } catch (err) {
    logger.warn("sarvi chat release failed", { id: p.id, message: (err as Error).message });
    const message = (err as Error).message;
    return { done: true, text: `Release did not start for ${p.id}: ${RELEASE_ERRORS[message.replace("core.err.", "")] ?? message}\nCheck the ticket's status before asking again.` };
  }
}

async function makeLive(ctx: Ctx, id: string) {
  ctx.ask = releaseQuestion(await releasePlan(ctx, id), id, 1);
  return { asked: true };
}

// ── Standing rules ("remember this") ─────────────────────────────────

const rulesOf = async (uid: string) => (await db.collection("sarviChatRules").where("uid", "==", uid).limit(50).get()).docs.map((d) => ({ id: d.id, text: String(d.get("text") ?? "") }));

// ── Tools ────────────────────────────────────────────────────────────

type Input = Record<string, unknown>;
interface Tool {
  description: string;
  schema: { properties: Record<string, unknown>; required?: string[] };
  run: (ctx: Ctx, i: Input) => Promise<unknown>;
}

const prop = (type: string, description: string, extra: object = {}) => ({ type, description, ...extra });
const STATUSES = ["open", "inProcess", "uat", "readyForApproval", "approved", "live", "closed", "hold"];
const PRIORITIES = ["low", "medium", "high", "critical", "showstopper"];

const TOOLS: Record<string, Tool> = {
  list_projects: {
    description: "Projects this user may use (id + name). Call before raising a ticket when the project is not obvious.",
    schema: { properties: {} },
    run: async (ctx) => {
      const all = [{ id: MULTISARV_ID, name: "MultiSarv Core" }, ...(await listProjects()).map((p) => ({ id: p.id, name: p.name }))];
      const seen = new Set<string>();
      return all.filter((p) => projectAllowed(ctx.me, p.id) && !seen.has(p.id) && seen.add(p.id));
    },
  },
  list_tickets: {
    description:
      "List tickets this user may see (newest first). Use waiting_for_me for 'which tickets are waiting for me' (Ready for Approval or Hold - Waiting for You).",
    schema: {
      properties: {
        kind: prop("string", "dev (default) or client", { enum: ["dev", "client"] }),
        status: prop("string", "Filter by status", { enum: STATUSES }),
        project: prop("string", "Project id"),
        assignee: prop("string", "me, sarvi, none, or a person's name"),
        waiting_for_me: prop("boolean", "Only tickets that need the owner"),
        limit: prop("number", "Max rows (default 20, max 50)"),
      },
    },
    run: async (ctx, i) => {
      let rows = await listFor(ctx, i.kind === "client" ? "client" : "dev");
      if (i.status) rows = rows.filter((t) => t.status === i.status);
      if (i.project) rows = rows.filter((t) => t.projectId === i.project);
      if (i.assignee) {
        const a = await whoIs(ctx, i.assignee);
        rows = rows.filter((t) => (t.assignedTo?.uid ?? null) === a);
      }
      if (i.waiting_for_me === true) rows = rows.filter((t) => t.status === "readyForApproval" || (t.status === "hold" && (t.holdReason ?? "waitingYou") === "waitingYou"));
      const limit = Math.min(Math.max(Number(i.limit) || 20, 1), 50);
      return { total: rows.length, tickets: rows.slice(0, limit).map(brief) };
    },
  },
  status_counts: {
    description: "Today's status: ticket counts by status (Hold split by reason) and what needs the owner. Optional project filter.",
    schema: { properties: { project: prop("string", "Project id"), kind: prop("string", "dev (default) or client", { enum: ["dev", "client"] }) } },
    run: async (ctx, i) => {
      let rows = await listFor(ctx, i.kind === "client" ? "client" : "dev");
      if (i.project) rows = rows.filter((t) => t.projectId === i.project);
      const counts: Record<string, number> = {};
      for (const t of rows) counts[statusText(t)] = (counts[statusText(t)] ?? 0) + 1;
      const needs = rows.filter((t) => t.status === "readyForApproval" || (t.status === "hold" && (t.holdReason ?? "waitingYou") === "waitingYou"));
      return { total: rows.length, counts, needsOwner: needs.slice(0, 20).map(brief) };
    },
  },
  get_ticket: {
    description: "One ticket with its latest comments, its Sarvi task (status, preview) and release (deploy) state.",
    schema: { properties: { id: prop("string", "Ticket id, e.g. DEV-000180") }, required: ["id"] },
    run: async (ctx, i) => {
      const snap = await db.collection("tickets").doc(String(i.id ?? "").trim().toUpperCase()).get();
      const t = snap.data();
      const module = t?.kind === "client" ? "clientTickets" : "devTickets";
      // Same visibility as the Tickets pages: module view + Project Access + Dev scope.
      if (!t || !hasModule(ctx.me, module, "view") || !devVisible(ctx.uid, ctx.me, t)) throw new Error("Ticket not found, or you have no access to it.");
      const comments = await snap.ref.collection("comments").orderBy("at", "desc").limit(15).get();
      const task = typeof t.ceoTaskId === "string" ? (await db.collection("ceoTasks").doc(t.ceoTaskId).get()).data() : null;
      return {
        id: snap.id,
        kind: t.kind,
        title: t.title,
        description: String(t.description ?? "").slice(0, 3000),
        status: statusText(t),
        priority: t.priority ?? "medium",
        project: t.projectId,
        module: t.module ?? null,
        raisedBy: t.raisedBy?.name ?? null,
        assignee: t.assignedTo?.name ?? "Unassigned",
        updated: ist(ms(t.updatedAt)),
        release: t.release ?? null,
        sarviTask: task ? { status: task.status, previewUrl: task.previewUrl ?? null, branch: task.branch ?? null } : null,
        recentComments: comments.docs.reverse().map((c) => ({ by: (c.get("by") as { name?: string } | undefined)?.name, type: c.get("type"), text: String(c.get("text") ?? "").slice(0, 600), at: ist(ms(c.get("at"))) })),
      };
    },
  },
  sarvi_usage: {
    description: "Sarvi's Claude usage: 5-hour and weekly limits (percent used and reset time).",
    schema: { properties: {} },
    run: async () => {
      const d = (await db.collection("ceoSettings").doc("usage").get()).data() ?? {};
      const w = (x: { utilization?: number; resetsAt?: unknown } | undefined) =>
        typeof x?.utilization === "number" ? { usedPercent: Math.round(x.utilization * 100), resets: ist(ms(x.resetsAt)) } : null;
      return { fiveHour: w(d.fiveHour), weekly: w(d.sevenDay), updated: ist(ms(d.updatedAt)), note: "Your own Claude use is not included." };
    },
  },
  raise_ticket: {
    description:
      "Raise a Dev (or Client) ticket. Title and description MUST be clear English even if the owner spoke Marathi. Returns the ticket id. Assignee 'sarvi' starts Sarvi's work on it.",
    schema: {
      properties: {
        title: prop("string", "Short English title (3-150 chars)"),
        description: prop("string", "English description: problem, expected result"),
        projectId: prop("string", "Project id (see list_projects)"),
        priority: prop("string", "Priority (default medium)", { enum: PRIORITIES }),
        assignee: prop("string", "me, sarvi, or a person's name"),
        kind: prop("string", "dev (default) or client", { enum: ["dev", "client"] }),
      },
      required: ["title", "description", "projectId"],
    },
    run: async (ctx, i) => {
      const assignee = i.assignee ? await whoIs(ctx, i.assignee) : null;
      if (assignee === CEO_UID) {
        const busy = await usageGate(ctx, "raise_ticket", i);
        if (busy) return busy;
      }
      const r = (await raiseTicket.run(asUser(ctx, { kind: i.kind === "client" ? "client" : "dev", title: i.title as string, description: i.description as string, projectId: i.projectId as string, priority: i.priority as string | undefined, assignee }))) as { id: string };
      await onBehalf(r.id, ctx, "raised this ticket");
      await record(ctx, "raise_ticket", r.id);
      return { raised: r.id };
    },
  },
  update_ticket: {
    description: "Edit a ticket's title, description or priority (English). Pass only what changes.",
    schema: {
      properties: {
        id: prop("string", "Ticket id"),
        title: prop("string", "New title"),
        description: prop("string", "New full description"),
        priority: prop("string", "New priority", { enum: PRIORITIES }),
      },
      required: ["id"],
    },
    run: async (ctx, i) => {
      const id = String(i.id ?? "").trim().toUpperCase();
      const cur = (await db.collection("tickets").doc(id).get()).data();
      if (!cur || !devVisible(ctx.uid, ctx.me, cur)) throw new Error("Ticket not found, or you have no access to it.");
      await updateTicket.run(
        asUser(ctx, { id, title: (i.title as string) ?? cur.title, description: (i.description as string) ?? cur.description, projectId: cur.projectId as string, ...(i.priority ? { priority: i.priority as string } : {}) }),
      );
      await onBehalf(id, ctx, `updated ${[i.title && "title", i.description && "description", i.priority && "priority"].filter(Boolean).join(", ") || "the ticket"}`);
      await record(ctx, "update_ticket", id);
      return { updated: id };
    },
  },
  add_comment: {
    description:
      "Add a comment / point to a ticket (English). On a ticket assigned to Sarvi a comment is also an instruction to Sarvi, as on the ticket page.",
    schema: { properties: { id: prop("string", "Ticket id"), text: prop("string", "Comment text (English)") }, required: ["id", "text"] },
    run: async (ctx, i) => {
      const id = String(i.id ?? "").trim().toUpperCase();
      await addTicketComment.run(asUser(ctx, { id, text: `${String(i.text ?? "").trim()}\n\n— added by Sarvi on behalf of ${ctx.me.name} (from chat)` }));
      await record(ctx, "add_comment", id);
      return { commented: id };
    },
  },
  set_status: {
    description:
      "Change a ticket's status (flow: Open → In Process → UAT - Testing → Ready for Approval → Approved → Live → Closed; Hold needs a reason). 'live' only ASKS for the real Make Live (merge, deploy, website, APK): the app sends the question and reads the yes / no itself. 'closed' (and cancel) need the owner's yes first.",
    schema: {
      properties: {
        id: prop("string", "Ticket id"),
        status: prop("string", "New status", { enum: STATUSES }),
        holdReason: prop("string", "For hold only", { enum: ["fixError", "liveFailed", "waitingYou"] }),
        cancel: prop("boolean", "Owner cancels a ticket that never went Live (closes it). Needs a yes."),
      },
      required: ["id", "status"],
    },
    run: async (ctx, i) => {
      const id = String(i.id ?? "").trim().toUpperCase();
      const to = String(i.status);
      if (to === "live") return makeLive(ctx, id);
      if (to === "closed" || i.cancel === true) {
        const stop = await gate(ctx, "set_status", i, `set ${id} to ${STATUS_LABEL[to] ?? to}${i.cancel === true ? " (cancel — closes it without going Live)" : ""}`);
        if (stop) return stop;
      }
      await setTicketStatus.run(asUser(ctx, { id, status: to, holdReason: i.holdReason as string | undefined, cancel: i.cancel === true }));
      await onBehalf(id, ctx, `changed the status to ${STATUS_LABEL[to] ?? to}`);
      await record(ctx, "set_status", id, { to });
      return { id, status: STATUS_LABEL[to] ?? to };
    },
  },
  assign_ticket: {
    description: "Assign or reassign a ticket: 'me', 'sarvi' (starts Sarvi's work), a person's name, or 'none'.",
    schema: { properties: { id: prop("string", "Ticket id"), assignee: prop("string", "me, sarvi, none, or a name") }, required: ["id", "assignee"] },
    run: async (ctx, i) => {
      const id = String(i.id ?? "").trim().toUpperCase();
      const to = await whoIs(ctx, i.assignee);
      if (to === CEO_UID) {
        const busy = await usageGate(ctx, "assign_ticket", i);
        if (busy) return busy;
      }
      await assignTicket.run(asUser(ctx, { id, assignee: to }));
      await onBehalf(id, ctx, `assigned the ticket to ${to === CEO_UID ? "Sarvi" : to === null ? "nobody" : String(i.assignee)}`);
      await record(ctx, "assign_ticket", id, { to });
      return { id, assignedTo: to === CEO_UID ? "Sarvi" : (to ?? "nobody") };
    },
  },
  start_sarvi_work: {
    description: "Start (or retry) Sarvi's work on a ticket: assigns it to Sarvi, or resumes it if it is on Hold. Stops at UAT; nothing is deployed.",
    schema: { properties: { id: prop("string", "Ticket id") }, required: ["id"] },
    run: async (ctx, i) => {
      const id = String(i.id ?? "").trim().toUpperCase();
      const cur = (await db.collection("tickets").doc(id).get()).data();
      if (!cur || !devVisible(ctx.uid, ctx.me, cur)) throw new Error("Ticket not found, or you have no access to it.");
      const busy = await usageGate(ctx, "start_sarvi_work", i);
      if (busy) return busy;
      if ((cur.assignedTo as { uid?: string } | null)?.uid === CEO_UID) {
        if (cur.status !== "hold") return { id, note: `Already with Sarvi (${statusText(cur)}). Nothing to start.` };
        await setTicketStatus.run(asUser(ctx, { id, status: "inProcess" }));
      } else await assignTicket.run(asUser(ctx, { id, assignee: CEO_UID }));
      await onBehalf(id, ctx, "started Sarvi's work");
      await record(ctx, "start_sarvi_work", id);
      return { id, started: true };
    },
  },
  remember_rule: {
    description: "Save a standing rule of the owner ('remember this'). Short, in English. It is followed in every later chat.",
    schema: { properties: { text: prop("string", "The rule") }, required: ["text"] },
    run: async (ctx, i) => {
      const text = String(i.text ?? "").trim().slice(0, 400);
      if (!text) throw new Error("Empty rule.");
      if ((await rulesOf(ctx.uid)).length >= 30) throw new Error("30 rules are saved already. Ask the owner which one to forget.");
      const ref = await db.collection("sarviChatRules").add({ uid: ctx.uid, text, at: now() });
      return { saved: ref.id, text };
    },
  },
  forget_rule: {
    description: "Delete a saved rule ('forget this') by its id from the rule list in the system prompt.",
    schema: { properties: { id: prop("string", "Rule id") }, required: ["id"] },
    run: async (ctx, i) => {
      const ref = db.collection("sarviChatRules").doc(String(i.id ?? ""));
      const d = await ref.get();
      if (!d.exists || d.get("uid") !== ctx.uid) throw new Error("No such rule.");
      await ref.delete();
      return { forgotten: String(d.get("text")) };
    },
  },
};

/** Sarvi work uses the Claude plan: at 95%+ of the 5-hour limit, ask first (same warning as the Sarvi page). */
async function usageGate(ctx: Ctx, tool: string, i: Input): Promise<string | null> {
  const u = ((await db.collection("ceoSettings").doc("usage").get()).get("fiveHour.utilization") as number | undefined) ?? 0;
  if (u < 0.95) return null;
  return gate(ctx, tool, i, `the 5-hour Claude limit is ${Math.round(u * 100)}% used, so Sarvi may stop soon (start now, or wait for the reset)`);
}

// ── Claude Messages API ──────────────────────────────────────────────

type Block = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: Input } | { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean };
type Msg = { role: "user" | "assistant"; content: string | Block[] };

async function claude(key: { key: string; subscription: boolean }, system: string, messages: Msg[]): Promise<{ content: Block[]; stop_reason: string }> {
  const tools = Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.description, input_schema: { type: "object", ...t.schema } }));
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "anthropic-version": "2023-06-01",
      ...(key.subscription ? { authorization: `Bearer ${key.key}`, "anthropic-beta": "oauth-2025-04-20" } : { "x-api-key": key.key }),
    },
    body: JSON.stringify({ model: MODEL, max_tokens: 1500, system, tools, messages }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) throw new Error(`Claude API ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return (await res.json()) as { content: Block[]; stop_reason: string };
}

function systemPrompt(me: AdminDoc, rules: { id: string; text: string }[]) {
  return [
    `You are Sarvi, the chief of staff of MultiSarv. You chat with ${me.name} (role: ${me.role}) inside the MultiSarv Core app (web and Android). Today is ${new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "full" })} (IST).`,
    "You do the work yourself with your tools (tickets, status, comments, assigning, starting Sarvi's work). Never invent ticket ids, counts or statuses — read them with a tool. If a tool fails, say so plainly.",
    "LANGUAGE: reply in the language the owner wrote (Marathi if Marathi, English if English). Ticket titles, descriptions, comments and anything stored in the app are ALWAYS English.",
    "REPLY STYLE: short. First line = the answer or result. Then a short list only if needed. Always give the ticket id for anything raised or changed. No long explanations.",
    "No extra confirmation for simple actions the owner asked for: read, raise, comment, assign, start Sarvi's work. For risky steps — deploy, marking Live, merging code, deleting anything, closing a ticket, changing access / roles, anything that costs money — ask the owner a yes/no question in chat and wait for a clear yes in their NEXT message. To make a ticket live ('live कर', 'make it live'), call set_status with status 'live' straight away: the app then shows the owner the ticket list, asks, and acts on the reply by itself. You never ask that question and never release. Without a ticket id, list the Review and Approved tickets first; if more than one, ask which. Never say it is live until the ticket status is Live. You cannot delete or change access from chat: send the owner to the Sarvi page (Discard) or Users & Access.",
    "Status flow: Open → In Process → UAT - Testing → Ready for Approval → Approved → Live → Closed. Hold has a reason (Fix Error, Live Failed, Waiting for You). Closed only after Live (or an owner cancel).",
    "You can act only on projects this user has access to; the tools enforce it. Do not try to work around a permission error.",
    "Raising a ticket: pick the project (list_projects if unsure; ask one short question if it is really unclear), priority (default medium), assignee (me / sarvi / a person), and write a clear English title and description.",
    "If the user says 'remember this' save it with remember_rule; 'forget this' → forget_rule. Follow the saved rules below in every answer; if a request breaks one, say which rule and ask before going on.",
    rules.length ? `Saved rules of ${me.name}:\n${rules.map((r) => `- [${r.id}] ${r.text}`).join("\n")}` : "No saved rules yet.",
  ].join("\n");
}

async function converse(ctx: Ctx, history: Msg[], rules: { id: string; text: string }[]): Promise<string> {
  const key = await readClaudeKey();
  if (!key) {
    const has = (await db.collection("ceoSettings").doc("claude").get()).get("hasKey") === true;
    return has
      ? "I can't reach my Claude key from chat yet. The Core functions service account needs read access to the secret CEO_CLAUDE_API_KEY — the admin must grant it once."
      : "My Claude key is not set. Add it on the Sarvi page (Claude account → API key), then write to me again.";
  }
  const system = systemPrompt(ctx.me, rules);
  const messages = [...history];
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const out = await claude(key, system, messages);
    messages.push({ role: "assistant", content: out.content });
    const uses = out.content.filter((b): b is Extract<Block, { type: "tool_use" }> => b.type === "tool_use");
    if (out.stop_reason !== "tool_use" || !uses.length) {
      return out.content.filter((b): b is Extract<Block, { type: "text" }> => b.type === "text").map((b) => b.text).join("\n").trim() || "Done.";
    }
    const results: Block[] = [];
    for (const u of uses) {
      try {
        const tool = TOOLS[u.name];
        if (!tool) throw new Error(`Unknown tool ${u.name}`);
        results.push({ type: "tool_result", tool_use_id: u.id, content: JSON.stringify(await tool.run(ctx, u.input ?? {})).slice(0, 12_000) });
      } catch (err) {
        // HttpsError messages are `core.err.<key>` — readable enough for the model; it explains them to the owner.
        results.push({ type: "tool_result", tool_use_id: u.id, content: `ERROR: ${(err as Error).message}`, is_error: true });
      }
      // A release question ends the turn: it is sent exactly as written, and no further tool runs.
      if (ctx.ask) return ctx.ask.text;
    }
    messages.push({ role: "user", content: results });
  }
  return "That took too many steps and I stopped. Tell me the next small step and I will continue.";
}

// ── Trigger ──────────────────────────────────────────────────────────

/** Last messages of this chat as Claude turns (consecutive same-role turns merged; must start with the user). */
async function historyOf(chatId: string, current: FirebaseFirestore.QueryDocumentSnapshot | FirebaseFirestore.DocumentSnapshot): Promise<Msg[]> {
  const snap = await db.collection("chats").doc(chatId).collection("messages").orderBy("at", "desc").limit(HISTORY).get();
  const docs = [...snap.docs.filter((d) => d.id !== current.id).reverse(), current];
  const turns: Msg[] = [];
  for (const d of docs) {
    if (d.get("kind") === "system" || d.get("deleted") === true) continue;
    const text = String(d.get("text") ?? "").trim() || (d.get("attachment") ? "[attachment]" : "");
    if (!text) continue;
    const role = d.get("by") === CEO_UID ? "assistant" : "user";
    const last = turns[turns.length - 1];
    if (last && last.role === role) last.content = `${last.content as string}\n${text}`;
    else turns.push({ role, content: text });
  }
  while (turns.length && turns[0].role !== "user") turns.shift();
  return turns;
}

export const onSarviChatMessage = onDocumentCreated(
  { document: "chats/{chatId}/messages/{id}", region: "asia-south1", timeoutSeconds: 300, memory: "512MiB" },
  async (event) => {
    const { chatId, id } = event.params;
    const snap = event.data;
    if (!snap) return;
    const by = String(snap.get("by") ?? "");
    // Only a person writing in their own chat with Sarvi (`{uid}__ceo-agent`).
    if (by === CEO_UID || snap.get("kind") === "system" || chatId !== chatIdOf(by, CEO_UID)) return;
    // A trigger can be delivered twice — answer once.
    try {
      await db.collection("sarviChatRuns").doc(`${chatId}__${id}`).create({ at: now() });
    } catch {
      return;
    }
    const me = await loadAdmin(by);
    // DEV-000231: also covers a message written before the access was taken away.
    if (!me?.active || !hasSarvi(me)) return;
    const say = (text: string) => sarviReply(by, text);
    // DEV-000230: a release question counts as asked only once it is in the chat.
    const ask = async (text: string, release?: Release) => {
      await say(text);
      if (release) await db.collection("sarviChatPending").doc(by).set({ ...release, tool: RELEASE_TOOL, at: Date.now() });
    };
    try {
      // DEV-000239 (owner's condition): only the owner's (Master's) messages use the Claude token or change anything.
      if (!isMaster(me)) {
        await say("Sarvi chat replies are available to the owner only. Please use the Dev Tickets / Client Tickets pages.");
        return;
      }
      const ctx: Ctx = { uid: by, me, messageId: id };
      // First of all: this message uses up a waiting release question (a voice note or attachment cancels it too).
      const waiting = await takeRelease(by);
      let note = "";
      if (waiting) {
        const answer = await answerRelease(ctx, waiting, String(snap.get("text") ?? ""), snap.createTime?.toMillis() ?? 0);
        if (answer.done) return await ask(answer.text, answer.release);
        note = `${answer.text}\n\n`;
      }
      const attachment = snap.get("attachment") as { type?: string } | null;
      if (!String(snap.get("text") ?? "").trim() && attachment?.type?.startsWith("audio/")) {
        await say(`${note}I can't listen to voice notes yet. Please type it, or dictate with the mic on your keyboard — I will do it right away.`);
        return;
      }
      const reply = await converse(ctx, await historyOf(chatId, snap), await rulesOf(by));
      await ask(`${note}${reply}`, ctx.ask?.release);
    } catch (err) {
      logger.error("sarvi chat failed", { chatId, id, err });
      await say("Something went wrong on my side and I could not finish. Please send it again in a minute.").catch(() => {});
    }
  },
);
