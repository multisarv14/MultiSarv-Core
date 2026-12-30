/**
 * Client Tickets (CLT-000001) ani Dev Tickets (DEV-000001).
 *
 * Sagle writes ithe — ID counter transaction madhe (unique, kramane),
 * status workflow ani Module Access permissions server var tapasle jatat.
 * Panel fakt vachto (core Firestore rules).
 */
import { logger } from "firebase-functions";
import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import type { CallableRequest } from "firebase-functions/v2/https";

import { approveBlock, ceoProjectFor, createTask, dispatchCloud, requestStop, requireKey, taskAction } from "./ceo.js";
import { copyTaskChat } from "./ticketChat.js";
import { getProject, MULTISARV_ID } from "./projects.js";
import { discardPlan, holdPlan, resumePlan, questionOpen, mayMessage } from "./ticketHold.js";
import { pushTo } from "./push.js";
import { closeWaitsFor, releaseOf, webIsOut } from "./releaseStage.js";
import { allowedProjectIds, callable, db, FieldValue, fail, hasModule, hasSarvi, isMaster, isSuperRole, loadAdmin, now, projectAllowed, requireMaster, str, type AdminDoc } from "./shared.js";

const KINDS = {
  client: { prefix: "CLT", module: "clientTickets", path: "/client-tickets", label: "Client ticket" },
  dev: { prefix: "DEV", module: "devTickets", path: "/dev-tickets", label: "Dev ticket" },
} as const;
type Kind = keyof typeof KINDS;

export type Status = "open" | "inProcess" | "uat" | "readyForApproval" | "approved" | "live" | "closed" | "hold";
/** Why a ticket is on Hold (DEV-000182). Stored in `holdReason` while the status is `hold`. */
type HoldReason = "fixError" | "liveFailed" | "waitingYou";
const HOLD_REASONS: HoldReason[] = ["fixError", "liveFailed", "waitingYou"];
const HOLD_LABEL: Record<HoldReason, string> = { fixError: "Fix error", liveFailed: "Live failed", waitingYou: "Waiting for you" };

/**
 * Open → In Process → UAT - Testing → Ready for Approval → Approved → Live → Closed.
 * Changes Requested (owner rejects on preview) is only logged; the ticket goes back to In Process.
 * Hold from any step but Closed; Hold → In Process. Closed is allowed ONLY after Live (owner cancel is separate).
 * The stored value `uat` keeps its name (shown as "UAT - Testing"), so old tickets need no migration.
 */
const NEXT: Record<Status, Status[]> = {
  open: ["inProcess", "hold"],
  inProcess: ["uat", "readyForApproval", "hold"],
  uat: ["readyForApproval", "approved", "inProcess", "hold"],
  readyForApproval: ["approved", "inProcess", "hold"],
  approved: ["live", "inProcess", "hold"],
  live: ["closed", "hold"],
  closed: [],
  hold: ["inProcess"],
};

/** Description la UI var maryada nahi; fakt Firestore doc (1 MiB) madhe basel evdhi. */
const DESCRIPTION_MAX = 200_000;

/** Dropdown kram: Medium (default), Low, High, Critical, Showstopper. */
const PRIORITIES = ["medium", "low", "high", "critical", "showstopper"] as const;
type Priority = (typeof PRIORITIES)[number];

const priorityOf = (v: unknown): Priority => {
  if (v === undefined || v === null || v === "") return "medium";
  if (!PRIORITIES.includes(v as Priority)) fail("invalid-argument", "badPriority");
  return v as Priority;
};

/** DEV-000199: MultiSarv Core's own modules (key → name). */
const CORE_MODULES: Record<string, string> = {
  "core-home": "Home",
  "core-sarvi": "Sarvi",
  "core-registry": "Projects / Registry",
  "core-tickets": "Tickets",
  "core-finance": "Finance",
  "core-drive": "SarvDrive",
  "core-marketing": "Marketing",
  "core-company": "Company",
  "core-settings": "Settings",
  "core-access": "Users & Access",
};

/**
 * Module = tya project che app menus (core `projects` → `menus`, NOAI che
 * MARKETPLACE_MENUS). Multisarv (core) la app modules nahit → nehmi null.
 */
async function moduleOf(projectId: string, v: unknown): Promise<string | null> {
  if (v === undefined || v === null || v === "") return null;
  // DEV-000199: MultiSarv Core has its own module list (same keys as `CORE_MODULES` in src/pages/master/tickets/shared.tsx).
  if (projectId === MULTISARV_ID) {
    if (typeof v !== "string" || !CORE_MODULES[v]) fail("invalid-argument", "badModule");
    return v as string;
  }
  const p = await getProject(projectId);
  if (!p || typeof v !== "string" || !p.menus.includes(v)) fail("invalid-argument", "badModule");
  return v as string;
}

interface Person {
  uid: string;
  name: string;
  email: string;
}

const person = (uid: string, a: AdminDoc): Person => ({ uid, name: a.name, email: a.email });

/** Dev ticket "CEO Agent" la assign — agent kaam karto, UAT la preview deto, Closed kela ki deploy. */
export const CEO_UID = "ceo-agent";
export const CEO_PERSON: Person = { uid: CEO_UID, name: "Sarvi", email: "" };

/** CEO la ticket deu shakto, `@CEO` ne badal sangu shakto, Hold (pause) karu shakto (DEV-000231: `hasSarvi`). Approve = Master only. */
export const canRunCeo = (a: AdminDoc) => hasSarvi(a);
/** Assigned to Sarvi, or carries Sarvi's work (also after a reassign). */
export const isSarviTicket = (t: FirebaseFirestore.DocumentData) => (t.assignedTo as Person | null)?.uid === CEO_UID || !!t.ceoTaskId;

function kindOf(v: unknown): Kind {
  if (v !== "client" && v !== "dev") fail("invalid-argument", "badTicketKind");
  return v as Kind;
}

async function requirePerm(req: CallableRequest<unknown>, kind: Kind, perm: string) {
  const uid = req.auth?.uid;
  if (!uid) fail("unauthenticated", "signIn");
  const me = await loadAdmin(uid!);
  if (!me?.active) fail("permission-denied", "disabled");
  if (!hasModule(me, KINDS[kind].module, perm)) fail("permission-denied", "ticketDenied");
  return { uid: uid!, me: me!, by: person(uid!, me!) };
}

// ── Dev Tickets scope (firestore.rules `devScope` sobat same) ──────────
//
// Super admin: sagle. Itar: ticket cha project tyala allowed (Module Access
// madhe menus, kinva Multisarv — sagle Core users) AANI (assign permission,
// kinva swatahla assigned, kinva swatah raise kelela). Client Tickets la lagu nahi.

/**
 * Project Access (Master assigns it): applies to every role except Master, super admins and admins included.
 * A user without `projectAccess` yet keeps today's access (see `projectAllowed`), so a rollout locks nobody out.
 */
const projectOk = projectAllowed;

/**
 * Sarvi (`ceo-agent`) works only in the projects ticked for it in Project Access. Sarvi has no login, but it has an
 * `admins/ceo-agent` doc; when that doc has a `projectAccess` list, Sarvi may start work only inside it. No doc / no list =
 * not migrated yet (today's behaviour). Every start / refusal is written to `auditLogs` (`sarviAccess`) so Master can see
 * which project Sarvi worked in.
 */
export async function sarviMayWork(projectId: string): Promise<boolean> {
  const a = await loadAdmin(CEO_UID);
  if (!a || !Array.isArray(a.projectAccess)) return true;
  return a.projectAccess.includes(projectId);
}

async function logSarviAccess(projectId: string, ticketId: string | null, result: "started" | "denied") {
  await db
    .collection("auditLogs")
    .add({ action: "sarviAccess", by: CEO_UID, byEmail: "Sarvi", targetEmail: null, projectId, ticketId, result, at: now() })
    .catch(() => {});
}

type TicketData = { kind?: string; projectId?: string; assignedTo?: Person | null; raisedBy?: Person | null };

export function devVisible(uid: string, me: AdminDoc, t: TicketData): boolean {
  // Project first, for Client and Dev tickets and for super admins too.
  if (!projectOk(me, String(t.projectId ?? ""))) return false;
  if (t.kind !== "dev" || isSuperRole(me)) return true;
  return hasModule(me, "devTickets", "assign") || t.assignedTo?.uid === uid || t.raisedBy?.uid === uid;
}

/**
 * Assign fakt tya module cha "view" asnarya active admin la (Dev: tya project cha access pan).
 * "CEO Agent" — fakt Dev ticket, CEO chalavnara (`canRunCeo`) ani project CEO madhe asel tar.
 */
async function assignee(kind: Kind, uid: unknown, projectId: string, me?: AdminDoc): Promise<Person | null> {
  if (uid === null || uid === undefined || uid === "") return null;
  const id = str(uid, "badAssignee", 1, 128);
  if (id === CEO_UID) {
    if (kind !== "dev") fail("failed-precondition", "badAssignee");
    if (!me || !canRunCeo(me)) fail("permission-denied", "ceoTicketDenied");
    if (!(await ceoProjectFor(projectId))) fail("failed-precondition", "ceoTicketNoProject");
    if (!(await sarviMayWork(projectId))) {
      await logSarviAccess(projectId, null, "denied");
      fail("permission-denied", "sarviProjectDenied");
    }
    return CEO_PERSON;
  }
  const a = await loadAdmin(id);
  if (!hasModule(a, KINDS[kind].module, "view")) fail("failed-precondition", "badAssignee");
  if (!projectOk(a!, projectId)) fail("failed-precondition", "badAssignee");
  return person(id, a!);
}

/** Multisarv (master panel swatah) kinva core la mahit asleli project. */
async function project(v: unknown): Promise<string> {
  if (v === MULTISARV_ID) return MULTISARV_ID;
  const p = await getProject(v);
  if (!p) fail("invalid-argument", "badProject");
  return p!.id;
}

const ticketRef = (id: unknown) => db.collection("tickets").doc(str(id, "ticketNotFound", 5, 20));

async function loadTicket(id: unknown, kind?: Kind) {
  const ref = ticketRef(id);
  const snap = await ref.get();
  if (!snap.exists || (kind && snap.get("kind") !== kind)) fail("not-found", "ticketNotFound");
  return { ref, data: snap.data()!, kind: snap.get("kind") as Kind };
}

/** Ticket + permission + Dev scope — ID badalun dusra ticket ughadta yet nahi. */
export async function ticketFor(req: CallableRequest<unknown>, id: unknown, perm: string) {
  const t = await loadTicket(id);
  const p = await requirePerm(req, t.kind, perm);
  if (!devVisible(p.uid, p.me, t.data)) fail("permission-denied", "ticketDenied");
  return { ...t, ...p };
}

/** Comments / Updates thread — `type` comment kinva system update. */
export const log = (
  ref: FirebaseFirestore.DocumentReference,
  by: Person,
  entry: { type: "created" | "comment" | "status" | "assign" | "edit"; text?: string; from?: string; to?: string; reason?: string },
) =>
  ref.collection("comments").add({
    // undefined (udaharanartha pahilya assign la `from`) Firestore la chalat nahi.
    ...Object.fromEntries(Object.entries(entry).filter(([, v]) => v !== undefined)),
    by,
    at: now(),
  });

// ── Notifications (bell inbox `admins/{uid}/inbox` + push) ──────────

const STATUS_LABEL: Record<Status | "changesRequested", string> = {
  open: "Open",
  inProcess: "Working",
  uat: "Testing",
  readyForApproval: "Review",
  changesRequested: "Changes Requested",
  approved: "Approved",
  live: "Live",
  closed: "Closed",
  hold: "Hold",
};
const PRIORITY_LABEL: Record<Priority, string> = { medium: "Medium", low: "Low", high: "High", critical: "Critical", showstopper: "Showstopper" };
/** Project menus (`projects.ts`) → naav. */
const MENU_LABEL: Record<string, string> = {
  dashboard: "Dashboard",
  users: "Users",
  kyc: "KYC",
  tasks: "Tasks",
  disputes: "Disputes",
  payouts: "Payouts",
  ledger: "Ledger",
  notifications: "Notifications",
  catalog: "Catalog",
  residents: "Residents",
  bills: "Maintenance bills",
  finance: "Expenses & income",
  visitors: "Visitors",
  notices: "Notices",
  complaints: "Complaints",
  contacts: "Emergency contacts",
  garages: "Garages",
};
const statusName = (s: unknown, reason?: unknown) =>
  s === "hold" && HOLD_LABEL[reason as HoldReason] ? `Hold - ${HOLD_LABEL[reason as HoldReason]}` : (STATUS_LABEL[s as Status] ?? String(s ?? ""));
const priorityName = (p: unknown) => PRIORITY_LABEL[p as Priority] ?? "Medium";
const moduleName = (m: unknown) => (typeof m === "string" && m ? (CORE_MODULES[m] ?? MENU_LABEL[m] ?? m) : "—");

async function projectName(id: unknown) {
  if (id === MULTISARV_ID) return "MultiSarv Core";
  return (await getProject(id))?.name ?? String(id ?? "");
}

type FullTicket = TicketData & { title?: string; priority?: string; module?: string | null; status?: string };

/** Ha user ha ticket pahu shakto ka — module "view" + Dev scope (rules / `ticketFor` sobat same). */
const canSee = (uid: string, a: AdminDoc | undefined, kind: Kind, t: FullTicket) => !!a && hasModule(a, KINDS[kind].module, "view") && devVisible(uid, a, t);

/** SarvDrive "save to drive": can this user see the ticket whose attachment is being saved? */
export async function ticketVisibleTo(ticketId: string, uid: string, me: AdminDoc): Promise<boolean> {
  const snap = await db.collection("tickets").doc(ticketId).get();
  if (!snap.exists || (snap.get("kind") !== "client" && snap.get("kind") !== "dev")) return false;
  return canSee(uid, me, snap.get("kind") as Kind, snap.data() as FullTicket);
}

/**
 * Ticket banla / badalla — sambandhit lokanna bell (inbox) + push (web ani phone app). Recipients:
 * ticket chya project la map kelele users (Module Access → projects), raise karnara, assignee,
 * `extra` (juna assignee, mention), comment kelele; navin ticket la triage sathi `assign` permission
 * asnare. Pratyekache access tapasun — ticket disat nasel tar kahich nahi. Karnaryala nahi.
 */
async function notifyTicket(opts: {
  kind: Kind;
  id: string;
  ticket: FullTicket;
  by: Person;
  headline: string;
  /** "Amit changed the status from Open → In Process" */
  line: string;
  extra?: string[];
  triage?: boolean;
  /** uid → hyala vegla line (udaharanartha "assigned this ticket to you", "mentioned you"). */
  personal?: Record<string, string>;
}) {
  const { kind, id, ticket, by } = opts;
  try {
    const want = new Set<string>([...(opts.extra ?? []), ...Object.keys(opts.personal ?? {})]);
    if (ticket.raisedBy?.uid) want.add(ticket.raisedBy.uid);
    if (ticket.assignedTo?.uid) want.add(ticket.assignedTo.uid);
    // Charchet asnare (comment kelele).
    const comments = await db.collection("tickets").doc(id).collection("comments").where("type", "==", "comment").limit(300).get();
    for (const c of comments.docs) {
      const u = (c.get("by") as Person | undefined)?.uid;
      if (u) want.add(u);
    }

    const admins = await db.collection("admins").where("active", "==", true).get();
    const byId = new Map(admins.docs.map((d) => [d.id, d.data() as AdminDoc]));
    if (opts.triage) for (const [u, a] of byId) if (hasModule(a, KINDS[kind].module, "assign")) want.add(u);
    // Project la map kelele users — navin ticket ani pratyek badal (Multisarv la mapping nahi, sagle users asta).
    const pid = String(ticket.projectId ?? "");
    if (pid && pid !== MULTISARV_ID) for (const [u, a] of byId) if (a.projects?.[pid]?.length) want.add(u);
    want.delete(by.uid);

    const recipients = [...want].filter((u) => canSee(u, byId.get(u), kind, ticket));
    if (!recipients.length) return;

    const project = await projectName(ticket.projectId);
    const details = [
      `Project: ${project}`,
      `Module: ${moduleName(ticket.module)}`,
      `Priority: ${priorityName(ticket.priority)}`,
      `Status: ${statusName(ticket.status, (ticket as { holdReason?: unknown }).holdReason)}`,
      `Assigned to: ${ticket.assignedTo?.name ?? "Unassigned"}`,
    ].join("\n");
    const title = `${opts.headline} — #${id}`;
    const link = `${KINDS[kind].path}/${id}`;

    for (let i = 0; i < recipients.length; i += 450) {
      const batch = db.batch();
      for (const u of recipients.slice(i, i + 450)) {
        const line = opts.personal?.[u] ?? opts.line;
        batch.set(db.collection("admins").doc(u).collection("inbox").doc(), {
          title,
          body: `${line}\n${ticket.title ?? ""}\n${details}`,
          byName: by.name,
          isRead: false,
          createdAt: now(),
          type: "ticket",
          ticketKind: kind,
          ticketId: id,
          link,
        });
      }
      await batch.commit();
    }
    await Promise.all(
      recipients.map((u) =>
        pushTo(u, {
          kind: "ticket",
          title,
          body: `${opts.personal?.[u] ?? opts.line} · ${ticket.title ?? ""}`.slice(0, 180),
          link,
          tag: `ticket-${id}`,
          ticketId: id,
        }),
      ),
    );
  } catch (err) {
    // Notification fail zala tari ticket che kaam zale ahe.
    logger.warn("ticket notify failed", { id, err });
  }
}

export const readTicket = async (ref: FirebaseFirestore.DocumentReference) => (await ref.get()).data() as FullTicket;

// ── CEO Agent ────────────────────────────────────────────────────────
//
// Ticket → CEO: assign = kaam suru; `@CEO …` comment = badal; Closed = approve (merge + deploy);
// Hold = radd; Hold → In Process = punha suru. CEO → ticket (`onCeoTaskTicket`): preview = UAT +
// link; deploy = Closed; fail = comment (deploy fail tar ticket parat In Process).

type CeoTicket = FullTicket & { description?: string; ceoTaskId?: string | null; sarviAsk?: string };
interface CeoTask {
  id: string;
  status?: string;
  pending?: unknown;
  needsRunner?: boolean;
  askCeo?: string | null;
  blockedCommand?: string | null;
}

export async function ceoTaskOf(t: FirebaseFirestore.DocumentData | undefined): Promise<CeoTask | null> {
  const id = typeof t?.ceoTaskId === "string" ? t.ceoTaskId : null;
  if (!id) return null;
  const snap = await db.collection("ceoTasks").doc(id).get();
  return snap.exists ? { id, ...(snap.data() as Omit<CeoTask, "id">) } : null;
}

/**
 * A reply that only confirms or thanks ("ok", "done", "theek ahe", "👍") answers Sarvi — it carries no work.
 * Anything with more words (e.g. "ok, also change the title") is still an instruction.
 */
const ACK = /^(ok(ay)?|done|yes|yep|thanks?|thank you|thx|got it|fine|good|great|nice|cool|perfect|theek|thik|theek hai|thik hai|theek ahe|thik ahe|barobar|bara|ho|haa?n?|ji|dhanyawad|dhanyavad|shukriya|👍|🙏|✅)(\s+(ok(ay)?|done|ahe|hai|ji|thanks?|sarvi|sir))?$/i;
export const isAck = (text: string) => ACK.test(text.trim().replace(/[.!,\s]+$/g, ""));

/** Runner ajun kaam karat ahe — navin action nako. */
const ceoBusy = (t: CeoTask) => !!t.pending || !!t.needsRunner || ["routing", "working", "deploying", "releasing"].includes(String(t.status));
/** Ya status nantar navin task lagto. */
const ceoEnded = (t: CeoTask | null) => !t || ["rejected", "failed", "deployed", "done", "waitingYou"].includes(String(t.status));

/** Firestore fields for a status change: the hold reason is stored only while the ticket is on Hold. */
export const statusPatch = (to: Status, reason?: HoldReason) => ({
  status: to,
  holdReason: to === "hold" ? (reason ?? "waitingYou") : FieldValue.delete(),
});

/**
 * History entries for a status change (who + when come from `log`). Readying → In Process is the owner asking for
 * changes: it is logged as "Changes Requested" first, then "In Process".
 */
export async function logMove(ref: FirebaseFirestore.DocumentReference, by: Person, from: string, to: Status, reason?: HoldReason) {
  if ((from === "readyForApproval" || from === "uat") && to === "inProcess") {
    await log(ref, by, { type: "status", from, to: "changesRequested" });
    await log(ref, by, { type: "status", from: "changesRequested", to });
    return;
  }
  await log(ref, by, { type: "status", from, to, ...(to === "hold" && { reason: reason ?? "waitingYou" }) });
}

export const ceoSay = (ref: FirebaseFirestore.DocumentReference, text: string) =>
  ref.collection("comments").add({ type: "comment", text: text.slice(0, 6000), mentions: [], by: CEO_PERSON, at: now() });

/** Ticket varun CEO task (title + description = command). Adhicha task chalu / preview asel tar toch. */
async function startCeo(ref: FirebaseFirestore.DocumentReference, by: Person, comment?: string) {
  const t = (await readTicket(ref)) as CeoTicket;
  if (!ceoEnded(await ceoTaskOf(t))) return;
  const pid = await ceoProjectFor(String(t.projectId ?? ""));
  if (!pid) return fail("failed-precondition", "ceoTicketNoProject");
  if (!(await sarviMayWork(String(t.projectId ?? "")))) {
    await logSarviAccess(String(t.projectId ?? ""), ref.id, "denied");
    return fail("permission-denied", "sarviProjectDenied");
  }
  await logSarviAccess(String(t.projectId ?? ""), ref.id, "started");
  const command = [
    `Dev ticket ${ref.id}: ${t.title ?? ""}`,
    `Priority: ${priorityName(t.priority)} · Module: ${moduleName(t.module)}`,
    "",
    String(t.description ?? "").slice(0, 12000),
    ...(comment ? ["", `Latest comment from ${by.name} (reply to it and act on it):`, comment] : []),
  ].join("\n");
  const taskId = await createTask({ uid: by.uid, name: by.name }, command, { projectId: pid, ticketId: ref.id, masterChat: (t as { sarviChat?: boolean }).sarviChat === true });
  const from = await db.runTransaction(async (tx) => {
    const st = (await tx.get(ref)).get("status") as Status;
    const move = st === "open" || st === "hold";
    tx.update(ref, { ceoTaskId: taskId, ...(move && statusPatch("inProcess")), updatedAt: now() });
    return move ? st : null;
  });
  if (from) await log(ref, CEO_PERSON, { type: "status", from, to: "inProcess" });
  await ceoSay(ref, "🤖 Started working on this ticket. A preview will be posted here when it is ready for UAT.");
  await dispatchCloud(taskId, true);
}

/**
 * Sarvi command → Dev ticket (auto). Ticket CEO la assign + In Process, task shi jodlela, tyamule
 * `onCeoTaskTicket` pudhche status ticket var pathavto. Task dispatch hoyachya adhi ha call karaycha.
 * Ticket cha project = ceoProjects.ticketProjectId (nasel tar CEO project id). Project ticket sathi
 * olkhla nahi tar null (task chalto, ticket banat nahi).
 */
export async function raiseTicketForCommand(
  by: { uid: string; name: string },
  command: string,
  ceoProjectId: string,
  taskId: string,
  fromChat = false,
): Promise<string | null> {
  const mapped = (await db.collection("ceoProjects").doc(ceoProjectId).get()).get("ticketProjectId");
  const projectId = typeof mapped === "string" && mapped ? mapped : ceoProjectId;
  if (projectId !== MULTISARV_ID && !(await getProject(projectId))) return null;
  const raiser: Person = { uid: by.uid, name: by.name, email: "" };
  const firstLine = command.trim().split("\n")[0].trim();
  // Placeholder only: the runner rewrites title + description in short English (`tidyTicket`) when the task starts.
  const title = (firstLine.length > 80 ? `${firstLine.slice(0, 77)}...` : firstLine).padEnd(3, ".");
  const counter = db.collection("counters").doc("devTickets");
  const id = await db.runTransaction(async (tx) => {
    const n = ((await tx.get(counter)).get("next") as number | undefined) ?? 1;
    const code = `${KINDS.dev.prefix}-${String(n).padStart(6, "0")}`;
    tx.set(counter, { next: n + 1 }, { merge: true });
    tx.create(db.collection("tickets").doc(code), {
      kind: "dev",
      number: n,
      title,
      description: command.slice(0, DESCRIPTION_MAX),
      projectId,
      priority: "medium" satisfies Priority,
      module: null,
      status: "inProcess" satisfies Status,
      raisedBy: raiser,
      assignedTo: CEO_PERSON,
      ceoTaskId: taskId,
      // Raised from a Sarvi chat: it keeps that chat for Master, shown on the Sarvi page too (ticketChat.ts).
      ...(fromChat && { sarviChat: true }),
      createdAt: now(),
      updatedAt: now(),
    });
    return code;
  });
  const ref = db.collection("tickets").doc(id);
  await db.collection("ceoTasks").doc(taskId).update({ ticketId: id, tidyTicket: true });
  if (fromChat) await copyTaskChat(ref, taskId);
  await log(ref, raiser, { type: "created" });
  await log(ref, raiser, { type: "assign", to: CEO_PERSON.name });
  await ceoSay(ref, "🤖 Started working on this ticket. A preview will be posted here when it is ready for UAT.");
  await notifyTicket({
    kind: "dev",
    id,
    ticket: await readTicket(ref),
    by: raiser,
    headline: "New Ticket Created",
    line: `${raiser.name} gave Sarvi a task`,
  });
  return id;
}

/**
 * A message typed in the Sarvi chat becomes a comment on the task's ticket (as the person who typed it), so the
 * ticket thread shows both sides. Ticket `@Sarvi` comments are already comments, so they never come through here.
 */
export async function mirrorToTicket(taskId: string, by: Person, text: string) {
  const ticketId = (await db.collection("ceoTasks").doc(taskId).get()).get("ticketId");
  if (typeof ticketId !== "string" || !ticketId) return;
  const ref = db.collection("tickets").doc(ticketId);
  const t = await ref.get();
  // A ticket raised from a Sarvi chat gets every task event already (ticketChat.ts).
  if (!t.exists || t.get("sarviChat") === true) return;
  await ref.collection("comments").add({ type: "comment", text: text.slice(0, 6000), mentions: [], by, at: now() });
}

/** Ticket steps where Sarvi's work is not running: a reply from the owner puts the ticket back to In Process. */
const REPLY_MOVES: Status[] = ["open", "uat", "readyForApproval", "hold"];

/**
 * The owner replies in the Sarvi chat of a task that is already finished or discarded (`rejected`), while its ticket is
 * not Closed / Live / Discarded: the reply starts new Sarvi work on that ticket again (same as a ticket comment does)
 * and the ticket shows In Process. Returns false when the ticket is Closed / Live (nothing to reopen) or has no ticket.
 */
export async function reopenFromChat(taskId: string, me: AdminDoc, by: Person, text: string): Promise<boolean> {
  const ticketId = (await db.collection("ceoTasks").doc(taskId).get()).get("ticketId");
  if (typeof ticketId !== "string" || !ticketId) return false;
  const ref = db.collection("tickets").doc(ticketId);
  if (!(await ref.get()).exists) return false;
  const t = (await readTicket(ref)) as CeoTicket;
  if (t.status === "closed" || t.status === "live") return false;
  if (!canRunCeo(me)) fail("permission-denied", "ceoTicketDenied");
  // The ticket's current Sarvi task must be over (or missing); a running one is answered through its own chat.
  if (!ceoEnded(await ceoTaskOf(t))) fail("failed-precondition", "ceoBusy");
  await requireKey();
  // A chat-raised ticket takes it into its Master-only chat (ticketChat.ts), not into the comments.
  const inChat = (t as { sarviChat?: boolean }).sarviChat === true;
  if (!inChat) await ref.collection("comments").add({ type: "comment", text: text.slice(0, 6000), mentions: [], by, at: now() });
  await startCeo(ref, by, text.slice(0, 4000));
  await moveToInProcess(ref, by);
  // The old chat keeps what was said and where the work went on (the ticket now follows the new task).
  const events = db.collection("ceoTasks").doc(taskId).collection("events");
  await events.add({ role: "you", text: text.slice(0, 4000), byName: by.name, ...(!inChat && { mirrored: true }), at: now() });
  await events.add({ role: "system", text: `New work started on ${ref.id}; the ticket now follows the new Sarvi chat.`, at: now() });
  return true;
}

/** After the owner's reply started Sarvi's work: a ticket waiting at Open / UAT / Ready for Approval / Hold shows In Process. */
export async function moveToInProcess(ref: FirebaseFirestore.DocumentReference, by: Person) {
  const st = (await ref.get()).get("status") as Status;
  if (!REPLY_MOVES.includes(st)) return;
  await ref.update({ ...statusPatch("inProcess"), updatedAt: now() });
  await logMove(ref, by, st, "inProcess");
}

/** The ticket of a task, moved to In Process after the owner's reply in the Sarvi chat (only the ticket that follows this task). */
export async function replyStartedWork(taskId: string, by: Person) {
  const ticketId = (await db.collection("ceoTasks").doc(taskId).get()).get("ticketId");
  if (typeof ticketId !== "string" || !ticketId) return;
  const ref = db.collection("tickets").doc(ticketId);
  if (!(await ref.get()).exists) return;
  if ((await ref.get()).get("ceoTaskId") !== taskId) return;
  await moveToInProcess(ref, by);
}

/**
 * Hold / reassign only PAUSE (DEV-000185). The Sarvi task, its branch, preview and APK always stay; a run that is
 * still going is stopped safely (work so far stays on the branch). Deleting the work is `discardTicketWork` only.
 */
async function stopCeo(t: FirebaseFirestore.DocumentData, me: AdminDoc) {
  const task = await ceoTaskOf(t);
  const plan = holdPlan(task);
  if (!task || plan === "none") return;
  if (!canRunCeo(me)) fail("permission-denied", "ceoTicketDenied");
  if (plan === "busy") fail("failed-precondition", "ceoBusy");
  if (plan === "unqueue") {
    // Approved = waiting in the deploy queue. Back to the preview step (branch, preview and tests kept); `onCeoTaskQueue`
    // then clears its queue number and renumbers the rest, and "Deploy approved" no longer includes it.
    const ref = db.collection("ceoTasks").doc(task.id);
    await db.runTransaction(async (tx) => {
      const cur = await tx.get(ref);
      if (cur.get("status") !== "approved" || cur.get("pending") || cur.get("needsRunner") === true) fail("failed-precondition", "ceoBusy");
      tx.update(ref, { status: "preview", approvedAt: FieldValue.delete(), updatedAt: now() });
      tx.set(ref.collection("events").doc(), { role: "system", text: "Ticket put on Hold — taken out of the deploy queue. The work is kept.", byName: me.name, at: now() });
    });
    return;
  }
  await requestStop(task.id, me.name).catch(() => fail("failed-precondition", "ceoBusy"));
}

/** Hold → In Process: continue the same task and branch (previous work kept); a new task only when the old one ended. */
async function resumeCeo(t: FirebaseFirestore.DocumentData, me: AdminDoc, by: Person): Promise<boolean> {
  const task = await ceoTaskOf(t);
  const plan = resumePlan(task);
  if (plan === "none") return false;
  if (!canRunCeo(me)) fail("permission-denied", "ceoTicketDenied");
  // DEV-000231: "Continue…" sent to an open question would be recorded as its answer.
  if (!mayMessage(task, isMaster(me))) fail("permission-denied", "sarviMasterApproves");
  if (!task || plan === "new") return newCeoAllowed(me);
  if (plan === "busy") fail("failed-precondition", "ceoBusy");
  await requireKey();
  await taskAction(task!.id, "changes", "Continue the work on this ticket from where it was paused. Keep the previous work on this branch.", null, by.name);
  return false;
}

async function newCeoAllowed(me: AdminDoc) {
  if (!canRunCeo(me)) fail("permission-denied", "ceoTicketDenied");
  await requireKey();
  return true;
}

/**
 * Ready for Approval → Approved on a Sarvi ticket. Marks the Sarvi task approved (nothing is merged yet — the
 * project's "Deploy approved" button does that) and the ticket itself becomes Approved. A ticket whose task is not
 * waiting at preview (failed / discarded) cannot be approved.
 */
async function approveCeo(t: FirebaseFirestore.DocumentData, me: AdminDoc): Promise<void> {
  const task = await ceoTaskOf(t);
  if (!task) return;
  if (ceoBusy(task)) fail("failed-precondition", "ceoBusy");
  if (task.status === "approved") return;
  // DEV-000206 (7): a failed task that was rolled back keeps its work and can be approved again; every other state says why not.
  if (task.status !== "preview" && !(task.status === "failed" && (task as { rolledBack?: boolean }).rolledBack === true)) fail("failed-precondition", approveBlock(String(task.status)));
  if (!isMaster(me)) fail("permission-denied", "sarviMasterApproves");
  await taskAction(task.id, "approve", null, null, me.name);
}

/**
 * Discard = the only way to delete Sarvi's work (branch, preview). Reuses the task's `reject` action and runs only
 * when the owner confirmed (`confirm: true`); the web / mobile dialogs say the branch is deleted and it cannot be undone.
 */
export const discardTicketWork = callable<{ id?: string; confirm?: boolean }>(async (req) => {
  const { ref, data, me, by } = await ticketFor(req, req.data.id, "status");
  const task = await ceoTaskOf(data);
  const plan = discardPlan(task, req.data.confirm === true);
  if (!task || plan === "none") fail("failed-precondition", "ceoBadAction");
  if (!canRunCeo(me)) fail("permission-denied", "ceoTicketDenied");
  if (plan === "busy") fail("failed-precondition", "ceoBusy");
  if (plan === "needsConfirm") fail("failed-precondition", "ceoConfirmDiscard");
  await taskAction(task!.id, "reject", null, null, `${me.name} (discard)`);
  await log(ref, by, { type: "comment", text: "Discarded Sarvi's work (its branch was deleted)." });
  return { ok: true };
});

/** `@CEO …` comment (kinva CEO Agent la mention) — preview / fail var badal. true = CEO la gela. */
async function ceoChanges(ref: FirebaseFirestore.DocumentReference, me: AdminDoc, by: Person, text: string, mentioned: boolean) {
  const ask = text.replace(/^\s*@(?:sarvi|ceo(?:\s+agent)?)\b[\s:,-]*/i, "").trim();
  // Any comment on a ticket assigned to Sarvi is an instruction — no `@Sarvi` needed.
  if (!ask || !canRunCeo(me)) return false;
  const t = (await readTicket(ref)) as CeoTicket;
  if (t.assignedTo?.uid !== CEO_UID) return false;
  // DEV-000220: Live and Closed are read-only. A comment gets a short reply but never starts a run, never changes the
  // status and never brings back Approve / Discard. New work = a follow-up ticket (or an explicit reopen).
  if (t.status === "live" || t.status === "closed") {
    if (ask.length >= 3 && !isAck(ask)) await ceoSay(ref, `This ticket is ${t.status === "live" ? "Live" : "Closed"}, so I did not start any work and its status is unchanged. For new work, raise a Follow-up ticket from this page.`);
    return false;
  }
  const explicit = mentioned || ask !== text.trim();
  const task = await ceoTaskOf(t);
  const answering = questionOpen(task);
  // DEV-000231: answering Sarvi's "may I?" is approving — a comment from anyone else starts nothing.
  if (answering && !isMaster(me)) {
    await ceoSay(ref, "Only Master can answer Sarvi's question, so I did not start anything.");
    return false;
  }
  if (!answering && ask.length < 3) return false;
  // Hold is silent, except a Hold that Sarvi's own failed run put there: a comment there retries it.
  // A Hold from "Sarvi replied / asked" (task done) is the owner's turn to answer, so a comment there continues the work.
  if (t.status === "hold" && task?.status !== "failed" && task?.status !== "done" && task?.status !== "waitingYou") return false;
  // A plain "ok / done / theek ahe" answers Sarvi — it is not a new instruction and must never start a task.
  if (!answering && isAck(ask)) {
    await ceoSay(ref, "👍 Noted.");
    return true;
  }
  // No task, or the last one ended (discarded / deployed): the comment starts a new Sarvi task.
  if (ceoEnded(task) && !(task && ["failed", "done", "waitingYou"].includes(String(task.status)))) {
    await startCeo(ref, by, ask.slice(0, 4000));
    return true;
  }
  if (!task || ceoBusy(task) || !["preview", "failed", "done", "waitingYou"].includes(String(task.status))) {
    // Not actionable right now, but the Sarvi chat screen must still show what was said on the ticket.
    if (task) await db.collection("ceoTasks").doc(task.id).collection("events").add({ role: "you", text: ask.slice(0, 4000), byName: by.name, mirrored: true, at: now() });
    if (task && ceoBusy(task)) {
      // Sarvi is mid-run: keep the comment and send it as soon as the run reaches preview / failed (`runQueued`).
      await db.runTransaction(async (tx) => {
        const q = ((await tx.get(ref)).get("ceoQueued") as string[] | undefined) ?? [];
        tx.update(ref, { ceoQueued: [...q, `${by.name}: ${ask}`.slice(0, 4000)].slice(-10) });
      });
      // Start right away: stop the current run (work so far stays on the branch); `runQueued` then continues with this comment.
      const stopped = await requestStop(task.id, by.name).then(() => true, () => false);
      await ceoSay(
        ref,
        stopped
          ? "⏳ Pausing my current run to take your comment — I will start on it in a moment."
          : "⏳ Still busy with a step that cannot be paused — I have your comment and will start on it as soon as this step finishes.",
      );
    } else if (explicit) await ceoSay(ref, "This ticket has no Sarvi work to change.");
    return false;
  }
  await taskAction(task.id, "changes", ask.slice(0, 4000), null, by.name, [], undefined, undefined, true);
  if (t.status === "uat" || t.status === "readyForApproval" || t.status === "hold") {
    await ref.update({ ...statusPatch("inProcess"), updatedAt: now() });
    // An owner comment on a Ready for Approval ticket is "Changes Requested" (logged), then the ticket is In Process.
    await logMove(ref, by, String(t.status), "inProcess");
  }
  await ceoSay(ref, "🤖 Working on these changes. A new preview will be posted here.");
  return true;
}

/** Comments left while Sarvi was busy go to it as one "changes" request once the run is back at preview / failed. */
async function runQueued(ref: FirebaseFirestore.DocumentReference, taskId: string) {
  const queued = ((await ref.get()).get("ceoQueued") as string[] | undefined) ?? [];
  if (!queued.length) return;
  try {
    // The runner may still be closing the run that just ended — wait (max ~20 s) until it is free.
    for (let i = 0; i < 10; i++) {
      const t = (await db.collection("ceoTasks").doc(taskId).get()).data();
      if (!t?.pending && !t?.needsRunner) break;
      await new Promise((r) => setTimeout(r, 2000));
    }
    // DEV-000231: a queued comment (maybe not Master's) must never be read as the answer to Sarvi's question.
    if (questionOpen((await db.collection("ceoTasks").doc(taskId).get()).data() as never)) return;
    await taskAction(taskId, "changes", queued.join("\n\n").slice(0, 4000), null, "ticket comment", [], undefined, undefined, true);
    await ref.update({ ceoQueued: [], updatedAt: now() });
    const st = (await ref.get()).get("status") as Status;
    if (st === "uat" || st === "readyForApproval" || st === "hold") {
      await ref.update(statusPatch("inProcess"));
      await logMove(ref, CEO_PERSON, st, "inProcess");
    }
    await ceoSay(ref, "🤖 Picked up your earlier comment — working on it. A new preview will be posted here.");
  } catch (err) {
    // Runner not free yet — the comment stays queued; the next comment (or a Sarvi chat message) retries.
    logger.warn("ceo queued comment failed", { id: ref.id, err });
  }
}

/** DEV-000252: only the true test result — "Testing done" is said only when a browser test ran and passed. */
function testLine(r: { tested?: boolean; failed?: number } | undefined) {
  if (!r) return "";
  if (r.tested !== true) return "Not tested automatically — check the preview yourself before you approve.";
  return r.failed ? `Automatic test: ${r.failed} check(s) failed — look at them before you approve.` : "Testing done, please approve.";
}

/** CEO task cha status badalla → tyachya ticket var status + comment + notification. */
export const onCeoTaskTicket = onDocumentUpdated("ceoTasks/{id}", async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after?.ticketId || before.status === after.status) return;
  const ref = db.collection("tickets").doc(String(after.ticketId));
  const t = (await readTicket(ref)) as CeoTicket | undefined;
  // Ticket dusryala gela / navin task — juna task ticket la haat lavat nahi.
  if (!t || t.assignedTo?.uid !== CEO_UID || t.ceoTaskId !== event.params.id) return;

  // DEV-000206 (5): Approve on the Sarvi page moves the task only. The ticket follows (it showed Ready for Approval while the
  // queue showed Approved). When the approve came from the ticket, setTicketStatus is moving it right now: wait, then re-read.
  if (after.status === "approved" && (before.status === "preview" || before.status === "failed")) {
    await new Promise((r) => setTimeout(r, 4000));
    const fresh = (await readTicket(ref)) as CeoTicket | undefined;
    if (fresh && (fresh.status === "uat" || fresh.status === "readyForApproval")) {
      await ref.update({ ...statusPatch("approved"), updatedBy: CEO_PERSON, updatedAt: now() });
      await logMove(ref, CEO_PERSON, String(fresh.status), "approved");
    }
    return;
  }
  const events = await event.data!.after.ref.collection("events").orderBy("at", "desc").limit(15).get();
  const last = (role: string) => String(events.docs.find((d) => d.get("role") === role && d.get("text") && d.get("discuss") !== true)?.get("text") ?? "").trim();
  const link = `Sarvi task: /ceo?task=${event.params.id}`;
  // A ticket raised from a Sarvi chat keeps Sarvi's words in its Master-only chat (ticketChat.ts): never quoted here.
  const fromChat = (t as { sarviChat?: boolean }).sarviChat === true;
  const quoted = (role: string) => (fromChat ? "" : last(role));
  // "Waiting for limit reset · time": the ticket stays In Process (never Hold) and carries the reset time.
  if (after.status === "waitingLimit" || before.status === "waitingLimit") {
    await ref.update({ limitWait: after.status === "waitingLimit" ? { at: after.limitResetAt ?? null } : FieldValue.delete() });
  }
  // A run paused only to take a ticket comment is not a failure: no "stuck" message, no Hold. `runQueued` sends the
  // queued comment(s) to Sarvi and the ticket goes back to In Process.
  if (after.status === "failed" && after.stopped === true && (((await ref.get()).get("ceoQueued") as string[] | undefined) ?? []).length) {
    await runQueued(ref, event.params.id);
    return;
  }
  let to: Status | null = null;
  let reason: HoldReason | undefined;
  let headline: string;
  let text: string;
  switch (after.status) {
    case "waitingLimit": {
      const at = (after.limitResetAt?.toDate?.() as Date | undefined) ?? null;
      const when = at ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(at).replace(/\b(am|pm)\b/i, (m) => m.toLowerCase()) + " IST" : "";
      to = t.status === "hold" ? "inProcess" : null;
      headline = "Sarvi Waiting for Limit Reset";
      text = [
        `⏳ Waiting for limit reset${when ? ` · ${when}` : ""}. The Claude usage limit was reached.`,
        `Sarvi continues on the same branch (${after.branch ?? `ceo/${event.params.id}`}) from its last commit — retry ${after.limitWaits ?? 1} of 3. It stops at UAT; nothing is deployed and no APK is built without you.`,
        link,
      ].join("\n\n");
      break;
    }
    case "working":
      // Only the scheduler's restart after a limit wait; every other "working" is a normal run start.
      if (before.status !== "waitingLimit") return;
      headline = "Sarvi Resumed";
      text = [`🤖 Resumed after limit reset (retry ${after.limitWaits ?? 1} of 3).`, link].join("\n\n");
      break;
    case "preview":
      // Hold took an Approved task out of the deploy queue (it goes back to the preview step): nothing new to announce.
      if (before.status === "approved") return;
      // DEV-000182: Sarvi tested the preview itself (report posted) → Ready for Approval. No report yet → UAT - Testing.
      to = t.status === "inProcess" ? (after.uatReport ? "readyForApproval" : "uat") : null;
      headline = "Ticket Ready for Approval";
      text = [
        "🤖 Ready for Approval.",
        after.previewUrl && `Web preview: ${after.previewUrl}`,
        after.apkUrl && `Preview APK: ${after.apkUrl}`,
        quoted("ceo").slice(0, 3000),
        // DEV-000179: Sarvi already tested the preview — the report is in `last("ceo")`; ask for the approval.
        testLine(after.uatReport),
        'Open the preview, then: comment what to change (Sarvi replies here) · move to Approved to approve · Hold to pause (work is kept) · Discard to delete the work.',
        link,
      ]
        .filter(Boolean)
        .join("\n\n");
      break;
    case "deployed": {
      if (before.status !== "deploying" && before.status !== "releasing") return;
      // Merged and deployed. The ticket is Live only once nothing is left to release (Web live / APK done, DEV-000182);
      // until then it stays Approved. Closed is never set here — the owner closes a Live ticket.
      // Make Live: the ticket is Live once the website is live. The APK is a separate choice (Not needed / Build now /
      // Later) and never keeps a ticket Pending; the APK chip and "Build APK" show what is still to build.
      const releasePending = after.webPending === true;
      const goLive = !releasePending;
      to = t.status === "closed" || t.status === "live" ? null : goLive ? "live" : t.status === "approved" ? null : "approved";
      if (before.status === "releasing" && !goLive) return;
      headline = goLive ? "Ticket Live" : "Ticket Deployed";
      text = [
        goLive ? "🚀 Live — the release is out." : "🚀 Deployed. It becomes Live once Web live / APK is released.",
        quoted("ceo").slice(0, 2000),
        link,
      ]
        .filter(Boolean)
        .join("\n\n");
      break;
    }
    case "failed": {
      const deploy = before.status === "deploying" || before.status === "releasing";
      // One lifecycle: a failed Sarvi run puts the ticket on Hold too, so both show the same status. The CEO's own
      // Stop / Cancel is not a failure. A failed release = Live Failed; any other failure = Fix Error.
      // Auto rollback (deploy queue): the live check failed and Sarvi already restored the previous live version, so the
      // ticket goes back to In Process (changes needed), not Hold.
      const rolled = before.status === "deploying" && after.rolledBack === true;
      // Make Live (`ticketRelease.ts`): any failed step leaves the ticket Pending with the reason on it — never half-live.
      const makeLive = before.status === "deploying" && !!after.makeLive;
      // A failed APK build never pulls a Live / Closed ticket back to Hold (DEV-000252).
      to = makeLive || after.stopped === true || after.cancelled === true || t.status === "live" || t.status === "closed" ? null : rolled ? (t.status === "inProcess" ? null : "inProcess") : t.status === "hold" ? null : "hold";
      // DEV-000173: Sarvi stopped at a risky step and asked for the owner's yes / no — that is Waiting for You, not an error.
      const asking = typeof after.askCeo === "string" && after.askCeo !== "";
      reason = asking ? "waitingYou" : before.status === "releasing" ? "liveFailed" : "fixError";
      headline = asking ? "Sarvi Needs Your Yes" : makeLive ? "Make Live Failed" : rolled ? "Deploy Rolled Back" : deploy ? "Deploy Failed" : "Sarvi Stuck";
      text = [
        asking
          ? "❓ Sarvi needs your yes / no before a risky step — the ticket is on Hold."
          : makeLive
          ? `✘ Make Live did not finish${rolled ? " — the live check failed and the previous live version is back" : ""}. Nothing is half-live: the ticket stays Pending. Fix the reason below, or use Back to work.`
          : rolled
          ? "↩ Rolled back — the live check failed after deploying, so the previous live version is back. The ticket is In Process (changes needed)."
          : deploy
            ? "✘ Deploy failed — the ticket is on Hold."
            : "✘ Sarvi got stuck — the ticket is on Hold.",
        quoted("system").slice(0, 2000),
        asking ? 'Answer with a comment on this ticket: "yes" to allow it, or "no" / other instructions to do it another way.' : 'Retry with a comment on this ticket (or move it to In Process), or assign it to a developer.',
        link,
      ]
        .filter(Boolean)
        .join("\n\n");
      break;
    }
    case "waitingYou":
      // DEV-000260: Sarvi stopped mid-work to ask (a risky step or a decision). Not a failure: Hold - Waiting for You. The
      // work so far is on the task branch, and the answer continues the same run (same branch and Claude session).
      to = t.status === "live" || t.status === "closed" || (t.status === "hold" && (t as { holdReason?: unknown }).holdReason === "waitingYou") ? null : "hold";
      reason = "waitingYou";
      headline = "Sarvi Needs Your Answer";
      text = [
        "❓ Waiting for your answer — Sarvi stopped before a step that needs your yes. Nothing risky was done; the work so far is kept.",
        fromChat ? "Master can see the question in the Sarvi chat." : typeof after.askCeo === "string" ? after.askCeo.slice(0, 1500) : "",
        'Answer with a comment on this ticket: "yes" to allow it, or "no" / other instructions to do it another way. Sarvi continues from where it stopped.',
        link,
      ]
        .filter(Boolean)
        .join("\n\n");
      break;
    case "done":
      // Sarvi replied without changing code (an answer, a check or a plan) — not a failure. The CEO reads it in UAT.
      if (before.status !== "working") return;
      // DEV-000220: no code changed, so the ticket never goes to Testing / Review. Sarvi's answer / question waits for the
      // owner: Hold - Waiting for you, with the text kept on the ticket (`sarviAsk`).
      to = t.status === "inProcess" ? "hold" : null;
      reason = "waitingYou";
      // DEV-000221: a blocked command is a question to the owner — Hold - Waiting for you with the exact command, not a plain reply.
      if (typeof after.blockedCommand === "string" && after.blockedCommand && (t.status === "open" || t.status === "uat")) to = "hold";
      headline = after.blockedCommand ? "Sarvi Needs Your Approval" : "Sarvi Replied";
      text = [
        after.blockedCommand
          ? `⛔ Waiting for you — a command needs your approval${fromChat ? ". Master can see it in the Sarvi chat." : `:\n${String(after.blockedCommand).slice(0, 600)}`}`
          : "🤖 Sarvi replied (no code change).",
        quoted("ceo").slice(0, 3000),
        after.blockedCommand
          ? "Press Answer and reply (for example “approved, run it”), and Sarvi continues here."
          : "Read it, then: cancel the ticket if this answers it (nothing goes Live) · or comment what to do next (Sarvi continues here).",
        link,
      ]
        .filter(Boolean)
        .join("\n\n");
      break;
    case "rejected":
      headline = "Sarvi Work Discarded";
      text = "🗑 Sarvi's work discarded (its branch was deleted).";
      break;
    default:
      return;
  }
  // DEV-000179: the ticket carries the preview link + test result for its "Open preview" button; a new run clears it.
  if (after.status === "preview" && after.previewUrl) {
    const r = after.uatReport as { tested?: boolean; passed?: number; failed?: number } | undefined;
    await ref.update({ uat: { previewUrl: after.previewUrl, tested: r?.tested === true, passed: r?.passed ?? 0, failed: r?.failed ?? 0 } });
  } else if (after.status === "working" || after.status === "failed" || after.status === "waitingYou") {
    await ref.update({ uat: FieldValue.delete() });
  }
  // DEV-000220: what Sarvi is waiting on (a question, a blocked command, an answer) is shown on the ticket.
  if (after.status === "done" || after.status === "waitingYou" || (after.status === "failed" && after.stopped !== true && after.cancelled !== true)) {
    // `sarviAsk` is on the ticket itself, which others read: from a chat it only says where to look.
    const ask = fromChat
      ? "Sarvi is waiting for Master. Master can see the question in the Sarvi chat."
      : (typeof after.askCeo === "string" && after.askCeo) || (typeof after.blockedCommand === "string" && after.blockedCommand) || quoted("ceo") || quoted("system");
    if (ask) await ref.update({ sarviAsk: ask.slice(0, 1500) });
  } else if (after.status === "working" || after.status === "preview" || after.status === "deployed") {
    if (t.sarviAsk) await ref.update({ sarviAsk: FieldValue.delete() });
  }
  if (to) {
    await ref.update({ ...statusPatch(to, reason), updatedBy: CEO_PERSON, updatedAt: now() });
    await logMove(ref, CEO_PERSON, String(t.status), to, reason);
  }
  await ceoSay(ref, text);
  await notifyTicket({
    kind: "dev",
    id: ref.id,
    ticket: await readTicket(ref),
    by: CEO_PERSON,
    headline,
    line: `Sarvi:${text.split("\n")[0]}`,
    extra: typeof after.createdBy === "string" ? [after.createdBy] : [],
  });
  if (after.status === "preview" || after.status === "failed" || after.status === "done" || after.status === "waitingYou") await runQueued(ref, event.params.id);
});

/**
 * Ticket statuses that are right for each Sarvi task status (same table as `CEO_TICKET_STATUS` in src/api/ceo.ts).
 * The first one is the fix when the ticket shows something else. A ticket already in an accepted status is left alone,
 * so old "UAT" tickets keep their status and a Closed ticket is never reopened.
 */
const TICKET_FOR_TASK: Record<string, Status[] | undefined> = {
  routing: ["inProcess"],
  working: ["inProcess"],
  deploying: ["inProcess", "approved"],
  releasing: ["inProcess", "approved", "live"],
  preview: ["readyForApproval", "uat"],
  approved: ["approved"],
  deployed: ["live", "approved", "closed"],
  failed: ["hold"],
  waitingLimit: ["inProcess"],
  waitingYou: ["hold"],
};

/**
 * One-time / repeatable repair: make every Sarvi-assigned Dev ticket show the same status as its Sarvi task.
 * `dryRun` (default true) only lists the mismatches — nothing is written until the CEO runs it with `dryRun: false`.
 */
export const syncCeoTicketStatus = callable<{ dryRun?: boolean }>(async (req) => {
  await requireMaster(req);
  const dry = req.data.dryRun !== false;
  const snap = await db.collection("tickets").where("assignedTo.uid", "==", CEO_UID).get();
  const out: { id: string; from: string; to: string; task: string }[] = [];
  for (const d of snap.docs) {
    const taskId = d.get("ceoTaskId");
    if (typeof taskId !== "string" || !taskId) continue;
    const task = (await db.collection("ceoTasks").doc(taskId).get()).data();
    // A rolled-back deploy keeps the ticket In Process (changes needed), not Hold.
    const ok = task && (task.status === "failed" && task.rolledBack === true ? (["inProcess"] as Status[]) : TICKET_FOR_TASK[String(task.status)]);
    const have = d.get("status") as Status;
    // A ticket the owner put on Hold stays there; only a Hold from a failed run is repaired.
    if (!ok || ok.includes(have) || (have === "hold" && task.status !== "failed")) continue;
    const want = ok[0];
    out.push({ id: d.id, from: have, to: want, task: String(task.status) });
    if (dry) continue;
    const reason: HoldReason = task.status === "waitingYou" ? "waitingYou" : "fixError";
    await d.ref.update({ ...statusPatch(want, reason), updatedBy: CEO_PERSON, updatedAt: now() });
    await logMove(d.ref, CEO_PERSON, have, want, reason);
    if (want === "hold" && task.status !== "waitingYou") await ceoSay(d.ref, "✘ Sarvi's last run failed — the ticket is on Hold so both show the same status. Comment here to retry.");
  }
  return { dryRun: dry, changed: out };
});

/** DEV-000233: the release is out — Approved → Live (DEV-000252: `onTicketMadeLive` then closes it). */
async function goLive(ref: FirebaseFirestore.DocumentReference) {
  const moved = await db.runTransaction(async (tx) => {
    if ((await tx.get(ref)).get("status") !== "approved") return false;
    tx.update(ref, { ...statusPatch("live"), makeLiveRunning: false, makeLiveError: FieldValue.delete(), updatedBy: CEO_PERSON, updatedAt: now() });
    return true;
  });
  if (!moved) return;
  await logMove(ref, CEO_PERSON, "approved", "live");
  await ceoSay(ref, "🚀 Live — the release is out.");
}

/** Closes a Live ticket (DEV-000252: every ticket closes by itself once it is live). */
async function autoClose(ref: FirebaseFirestore.DocumentReference, why: string) {
  const closed = await db.runTransaction(async (tx) => {
    if ((await tx.get(ref)).get("status") !== "live") return false;
    tx.update(ref, { ...statusPatch("closed"), apkLater: FieldValue.delete(), makeLiveRunning: false, updatedBy: CEO_PERSON, updatedAt: now() });
    return true;
  });
  if (!closed) return;
  await logMove(ref, CEO_PERSON, "live", "closed");
  await ceoSay(ref, `✔ Closed automatically — ${why}`);
}

/** A Live ticket closes now, or stays Live while its release or APK is still missing (`closeWaitsFor`). */
export async function settleLiveTicket(ref: FirebaseFirestore.DocumentReference) {
  const t = (await ref.get()).data();
  if (!t || t.status !== "live") return;
  const task = await ceoTaskOf(t);
  if (!closeWaitsFor(task as unknown as Record<string, unknown> | null, t.apkChoice)) await autoClose(ref, "it is live.");
}

/**
 * DEV-000252 (owner's yes): repairs stuck tickets, old ones too. Approved with the website out and no unbuilt APK → Live
 * (`onTicketMadeLive` then closes it); already Live with nothing left → Closed. Only ticket statuses change: nothing is
 * merged, built or deployed.
 */
export async function settleReleasedTickets() {
  const snap = await db.collection("tickets").where("status", "in", ["approved", "live"]).get();
  for (const d of snap.docs) {
    try {
      if (d.get("status") === "live") {
        await settleLiveTicket(d.ref);
        continue;
      }
      const task = (await ceoTaskOf(d.data())) as unknown as Record<string, unknown> | null;
      if (task && webIsOut(task) && task.apkPending !== true) await goLive(d.ref);
    } catch (err) {
      logger.warn("ticket settle failed", { id: d.id, err });
    }
  }
}

/**
 * Copies the release stage (Web live / APK) of a ticket's Sarvi task onto the ticket (`release`), so the ticket
 * list and detail can show it to everyone who sees the ticket (ceoTasks are readable by super admins only).
 */
export const onCeoTaskRelease = onDocumentUpdated("ceoTasks/{id}", async (event) => {
  const after = event.data?.after.data();
  const before = event.data?.before.data();
  if (!before || !after?.ticketId) return;
  const a = releaseOf(after);
  const b = releaseOf(before);
  // DEV-000225: APK build state (queued / building / ready / failed) shown on the ticket; a comment on each change.
  const build = after.apkBuild as { state?: string; at?: { toMillis?: () => number }; reason?: string | null } | undefined;
  const buildBefore = (before.apkBuild as { state?: string } | undefined)?.state ?? null;
  const buildChanged = (build?.state ?? null) !== buildBefore;
  if (!buildChanged && a.web === b.web && a.apk === b.apk && a.apkUrl === b.apkUrl) return;
  const ref = db.collection("tickets").doc(String(after.ticketId));
  const t = (await readTicket(ref)) as CeoTicket | undefined;
  if (!t || t.ceoTaskId !== event.params.id) return;
  // DEV-000233: one "Web live" run ships every merged task but changes the status of only one of them; the others'
  // tickets stayed Approved. Only at the moment of release (pending → live): older tickets are left alone, and a status
  // change is `onCeoTaskTicket`'s job, not this one's.
  if (before.status === after.status && b.web === "pending" && a.web === "live" && t.status === "approved") await goLive(ref);
  // DEV-000252: also when the last thing it waited for is released without that step (nothing for the website, or its APK
  // was just built). Not while its APK is still unbuilt.
  else if (before.status === after.status && (b.web === "pending" || b.apk === "pending") && t.status === "approved" && webIsOut(after) && after.apkPending !== true) await goLive(ref);
  // DEV-000220: the APK link lives on the ticket too, so Download APK shows on every ticket that has one.
  await ref.update({
    release: { web: a.web, apk: a.apk },
    apkUrl: a.apkUrl ?? FieldValue.delete(),
    apkBuild: build?.state ? { state: build.state, at: build.at ?? null, reason: build.reason ?? null } : FieldValue.delete(),
  });
  if (buildChanged && build?.state && build.state !== "queued") {
    const time = new Date().toLocaleString("en-GB", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
    const line: Record<string, string> = {
      building: `📦 APK build started (${time} IST).`,
      ready: `✔ APK build finished — APK ready (${time} IST).`,
      failed: `✘ APK build failed: ${String(build.reason ?? "no reason recorded")}`,
    };
    if (line[build.state]) await ceoSay(ref, line[build.state]);
  }
});

/**
 * DEV-000221 (6): one-time backfill of the release chips and the APK link of tickets that went Live before DEV-000220,
 * from their existing Sarvi tasks. Writes ONLY `release` and `apkUrl` (and only where the ticket differs); no status or
 * other ticket data changes. `dryRun` (default true) just lists what would change; a ticket with no Sarvi task is skipped
 * (the ticket then shows the reason "no Sarvi release recorded" instead of an invented chip).
 */
export const backfillTicketRelease = callable<{ dryRun?: boolean }>(async (req) => {
  await requireMaster(req);
  const dry = req.data.dryRun !== false;
  const snap = await db.collection("tickets").where("kind", "==", "dev").get();
  const out: { id: string; status: string; from: unknown; to: unknown; apkUrl: string | null }[] = [];
  for (const d of snap.docs) {
    if (!["approved", "live", "closed"].includes(String(d.get("status")))) continue;
    const task = await ceoTaskOf(d.data());
    if (!task) continue;
    const r = releaseOf((await db.collection("ceoTasks").doc(task.id).get()).data() ?? {});
    const have = (d.get("release") ?? {}) as { web?: unknown; apk?: unknown };
    const needUrl = !!r.apkUrl && !d.get("apkUrl");
    if ((have.web ?? null) === r.web && (have.apk ?? null) === r.apk && !needUrl) continue;
    out.push({ id: d.id, status: String(d.get("status")), from: { web: have.web ?? null, apk: have.apk ?? null }, to: { web: r.web, apk: r.apk }, apkUrl: r.apkUrl });
    if (dry) continue;
    await d.ref.update({ release: { web: r.web, apk: r.apk }, ...(needUrl && { apkUrl: r.apkUrl }) });
  }
  return { dryRun: dry, changed: out };
});

/**
 * Deploy queue number (`ceoTasks.queuePos`, written by `deployQueue.ts`) → the ticket (`deployQueue`), so the ticket list
 * and detail show "Deploy #3" and why. Cleared when the task leaves the queue.
 */
export const onCeoTaskQueueTicket = onDocumentUpdated("ceoTasks/{id}", async (event) => {
  const after = event.data?.after.data();
  const before = event.data?.before.data();
  if (!before || !after?.ticketId) return;
  const key = (d: typeof after) => `${d.queuePos ?? ""}|${d.queueReason ?? ""}|${d.status === "deploying" && d.deployCurrent !== false ? 1 : 0}`;
  if (key(before) === key(after)) return;
  const ref = db.collection("tickets").doc(String(after.ticketId));
  const t = (await readTicket(ref)) as CeoTicket | undefined;
  if (!t || t.ceoTaskId !== event.params.id) return;
  const pos = typeof after.queuePos === "number" ? after.queuePos : null;
  await ref.update({
    deployQueue: pos ? { pos, reason: String(after.queueReason ?? ""), running: after.status === "deploying" && after.deployCurrent !== false } : FieldValue.delete(),
  });
});

// ── Callables ────────────────────────────────────────────────────────

export const raiseTicket = callable<{
  kind?: string;
  title?: string;
  description?: string;
  projectId?: string;
  assignee?: string | null;
  priority?: string;
  module?: string | null;
}>(async (req) => {
  const kind = kindOf(req.data.kind);
  const { me, by } = await requirePerm(req, kind, "raise");
  const title = str(req.data.title, "badTitle", 3, 150);
  const description = str(req.data.description, "badDescription", 3, DESCRIPTION_MAX);
  const projectId = await project(req.data.projectId);
  if (!projectOk(me, projectId)) fail("permission-denied", "badProject");
  const priority = priorityOf(req.data.priority);
  const module = await moduleOf(projectId, req.data.module);
  // Raise kartana assign — fakt assign permission asel tar.
  const assigned =
    req.data.assignee && hasModule(me, KINDS[kind].module, "assign") ? await assignee(kind, req.data.assignee, projectId, me) : null;
  if (assigned?.uid === CEO_UID) await requireKey();

  const { prefix } = KINDS[kind];
  const counter = db.collection("counters").doc(`${kind}Tickets`);
  const id = await db.runTransaction(async (tx) => {
    const n = ((await tx.get(counter)).get("next") as number | undefined) ?? 1;
    const code = `${prefix}-${String(n).padStart(6, "0")}`;
    tx.set(counter, { next: n + 1 }, { merge: true });
    // Doc id = ticket ID → create() duplicate asel tar fail (unique guarantee).
    tx.create(db.collection("tickets").doc(code), {
      kind,
      number: n,
      title,
      description,
      projectId,
      priority,
      module,
      status: "open" satisfies Status,
      raisedBy: by,
      assignedTo: assigned,
      createdAt: now(),
      updatedAt: now(),
    });
    return code;
  });

  const ref = db.collection("tickets").doc(id);
  await log(ref, by, { type: "created" });
  if (assigned) await log(ref, by, { type: "assign", to: assigned.name });
  await notifyTicket({
    kind,
    id,
    ticket: await readTicket(ref),
    by,
    headline: "New Ticket Created",
    line: `${by.name} created a new ticket`,
    triage: true,
    personal: assigned && assigned.uid !== by.uid ? { [assigned.uid]: `${by.name} created a new ticket and assigned it to you` } : {},
  });
  if (assigned?.uid === CEO_UID) await startCeo(ref, by);
  return { id };
});

export const updateTicket = callable<{
  id?: string;
  title?: string;
  description?: string;
  projectId?: string;
  priority?: string;
  module?: string | null;
}>(
  async (req) => {
    const { ref, data, kind, me, by } = await ticketFor(req, req.data.id, "edit");
    // DEV-000231: the title and description of Sarvi's ticket are its instructions.
    if (isSarviTicket(data) && !canRunCeo(me)) fail("permission-denied", "ceoTicketDenied");
    const projectId = await project(req.data.projectId);
    if (projectId !== data.projectId && !projectOk(me, projectId)) fail("permission-denied", "badProject");
    if (kind === "dev" && projectId !== data.projectId) {
      // Navin project: editor la allowed, ani assignee la pan tyacha access.
      const a = (data.assignedTo as Person | null)?.uid;
      // CEO cha kaam juna project chya repo var — adhi dusryala assign kara.
      if (a === CEO_UID) fail("failed-precondition", "ceoTicketBusy");
      if (a) await assignee(kind, a, projectId);
    }
    const patch = {
      title: str(req.data.title, "badTitle", 3, 150),
      description: str(req.data.description, "badDescription", 3, DESCRIPTION_MAX),
      projectId,
      // Juna client priority / module pathavat nasel tar te tasech rahtat.
      ...(req.data.priority !== undefined && { priority: priorityOf(req.data.priority) }),
      ...(req.data.module !== undefined && { module: await moduleOf(projectId, req.data.module) }),
    };
    await ref.update({ ...patch, updatedBy: by, updatedAt: now() });
    await log(ref, by, { type: "edit" });

    // Kay badalla — notification sathi.
    const changes: string[] = [];
    if (patch.title !== data.title) changes.push(`renamed the ticket from "${data.title}" to "${patch.title}"`);
    if (patch.description !== data.description) changes.push("updated the description");
    if (patch.projectId !== data.projectId) changes.push(`moved it from ${await projectName(data.projectId)} → ${await projectName(patch.projectId)}`);
    if (patch.priority !== undefined && patch.priority !== (data.priority ?? "medium")) {
      changes.push(`changed the priority from ${priorityName(data.priority)} → ${priorityName(patch.priority)}`);
    }
    if (patch.module !== undefined && (patch.module ?? null) !== (data.module ?? null)) {
      changes.push(`changed the module from ${moduleName(data.module)} → ${moduleName(patch.module)}`);
    }
    if (changes.length) {
      await notifyTicket({ kind, id: ref.id, ticket: await readTicket(ref), by, headline: "Ticket Updated", line: `${by.name} ${changes.join("; ")}` });
    }
    return { ok: true };
  },
);

export const assignTicket = callable<{ id?: string; assignee?: string | null }>(async (req) => {
  const { ref, data, kind, by, me } = await ticketFor(req, req.data.id, "assign");
  const next = await assignee(kind, req.data.assignee, String(data.projectId), me);
  const prev = (data.assignedTo as Person | null)?.uid ?? null;
  if ((next?.uid ?? null) === prev) return { ok: true };
  if (prev === CEO_UID && !canRunCeo(me)) fail("permission-denied", "ceoTicketDenied");
  if (next?.uid === CEO_UID) {
    if (data.status === "closed") fail("failed-precondition", "badStatusMove");
    await requireKey();
  }
  // CEO kadun kadhla — kaam thambto, pan branch / preview tasach rahato (delete = Discard only).
  if (prev === CEO_UID) await stopCeo(data, me);
  await ref.update({ assignedTo: next, updatedBy: by, updatedAt: now() });
  const before = data.assignedTo as Person | null;
  await log(ref, by, { type: "assign", from: before?.name, to: next?.name });
  const line = !next
    ? `${by.name} unassigned ${before?.name ?? "the ticket"}`
    : before
      ? `${by.name} reassigned the ticket from ${before.name} → ${next.name}`
      : `${by.name} assigned the ticket to ${next.name}`;
  await notifyTicket({
    kind,
    id: ref.id,
    ticket: await readTicket(ref),
    by,
    headline: before && next ? "Ticket Reassigned" : next ? "Ticket Assigned" : "Ticket Unassigned",
    line,
    // Juna assignee — ajun ticket disat asel tarach (canSee tapasto).
    extra: before ? [before.uid] : [],
    personal: {
      ...(next && next.uid !== by.uid && { [next.uid]: `${by.name} assigned this ticket to you` }),
      ...(before && before.uid !== by.uid && next && { [before.uid]: `${by.name} reassigned this ticket from you to ${next.name}` }),
    },
  });
  if (next?.uid === CEO_UID) await startCeo(ref, by);
  return { ok: true };
});

/**
 * `holdReason` is required for Hold (Fix Error / Live Failed / Waiting for You, default Waiting for You).
 * `cancel: true` (super admin only) closes a ticket that never went Live — the only way to Closed without Live.
 */
export const setTicketStatus = callable<{ id?: string; status?: string; holdReason?: string; cancel?: boolean; confirmNoChanges?: boolean }>(async (req) => {
  const { ref, by, me, data } = await ticketFor(req, req.data.id, "status");
  const to = req.data.status as Status;
  const cancel = req.data.cancel === true;
  if (cancel && (to !== "closed" || !isSuperRole(me))) fail("permission-denied", "badStatusMove");
  const reason: HoldReason = HOLD_REASONS.includes(req.data.holdReason as HoldReason) ? (req.data.holdReason as HoldReason) : "waitingYou";
  const allowed = (cur: Status) => NEXT[cur]?.includes(to) || (cancel && cur !== "closed");
  // DEV-000231: on Sarvi's ticket, Approved / Live / Closed approve the work (Master only); other moves need Sarvi access.
  if (isSarviTicket(data)) {
    const approves = to === "approved" || to === "live" || (to === "closed" && !cancel);
    if (approves ? !isMaster(me) : !canRunCeo(me)) fail("permission-denied", approves ? "sarviMasterApproves" : "ceoTicketDenied");
  }
  // CEO cha ticket: Approved = mark the Sarvi task approved, Hold = pause (work kept), Hold → In Process = same branch var punha suru.
  let restart = false;
  // DEV-000220 (G): Review by hand on a Sarvi ticket with no preview / report = nothing changed yet. The owner must confirm.
  // DEV-000221: the same warning on Approve (UAT - Testing / Ready for Approval → Approved) when there is no preview.
  const needsPreview = to === "readyForApproval" || (to === "approved" && (data.status === "uat" || data.status === "readyForApproval"));
  if (needsPreview && (data.assignedTo as Person | null)?.uid === CEO_UID && !data.uat && req.data.confirmNoChanges !== true) fail("failed-precondition", "noChangesYet");
  if ((data.assignedTo as Person | null)?.uid === CEO_UID && allowed(data.status as Status)) {
    if (to === "approved") {
      await approveCeo(data, me);
      await ceoSay(ref, `✔ Approved by ${me.name}. It is deployed when "Deploy approved" merges it, and goes Live after the release.`);
    } else if (to === "hold" || cancel) await stopCeo(data, me);
    else if (data.status === "hold") restart = await resumeCeo(data, me, by);
    // DEV-000220 (H): Open -> Working starts Sarvi by itself (startCeo does nothing if a Sarvi task is already running).
    else if (to === "inProcess" && data.status === "open") restart = await newCeoAllowed(me);
  }
  const from = await db.runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).get("status") as Status;
    if (!allowed(cur)) fail("failed-precondition", "badStatusMove");
    // DEV-000192: `cancelled` marks a ticket the owner closed without Live — every list shows it as "Discarded".
    tx.update(ref, { ...statusPatch(to, reason), ...(cancel && cur !== "live" && { cancelled: true }), updatedBy: by, updatedAt: now() });
    return cur;
  });
  if (cancel && from !== "live") await log(ref, by, { type: "comment", text: "Cancelled by the owner — the ticket is closed without going Live." });
  await logMove(ref, by, from, to, reason);
  if (to === "hold" && (data.assignedTo as Person | null)?.uid === CEO_UID && data.ceoTaskId) {
    await ceoSay(ref, "⏸ On Hold — paused. Sarvi's work is kept (branch and preview stay). Move to In Process to continue, or use Discard to delete the work.");
  }
  const headline =
    to === "closed" ? "Ticket Closed" : to === "hold" ? "Ticket On Hold" : from === "hold" ? "Ticket Resumed" : (from === "uat" || from === "readyForApproval") && to === "inProcess" ? "Changes Requested" : "Ticket Status Changed";
  await notifyTicket({
    kind: (await ref.get()).get("kind") as Kind,
    id: ref.id,
    ticket: await readTicket(ref),
    by,
    headline,
    line: `${by.name} changed the status from ${statusName(from)} → ${statusName(to, reason)}`,
  });
  if (restart) await startCeo(ref, by);
  return { ok: true };
});

/**
 * DEV-000220 (H): the "Start" button of "Sarvi has not started" — a Sarvi ticket that is Open / Working / Hold but has no
 * live Sarvi task. Starts one (same as assigning) and moves Open / Hold to Working. Nothing else is touched.
 */
export const startSarviTicket = callable<{ id?: string }>(async (req) => {
  const { ref, by, me, data } = await ticketFor(req, req.data.id, "status");
  if ((data.assignedTo as Person | null)?.uid !== CEO_UID) fail("failed-precondition", "badStatusMove");
  if (!["open", "inProcess", "hold"].includes(String(data.status))) fail("failed-precondition", "badStatusMove");
  if (!ceoEnded(await ceoTaskOf(data))) fail("failed-precondition", "ceoBusy");
  await newCeoAllowed(me);
  await startCeo(ref, by);
  return { ok: true };
});

/**
 * DEV-000221 (1): a ticket assigned to Sarvi with status Working (In Process) but no Sarvi task never gets worked on (the
 * start failed, or it was moved by hand). This starts one — same as the Start button / assigning. Only Working tickets
 * assigned to Sarvi are touched; Open tickets (and tickets of other people) are never started here. A ticket changed in the
 * last 2 minutes is left alone so it cannot race with the call that is starting it. If the start cannot happen the reason
 * is written on the ticket once (it then shows "Sarvi has not started" with the Start button).
 */
export async function startStuckSarviTickets(dryRun = false): Promise<{ id: string; started: boolean; error?: string }[]> {
  const snap = await db.collection("tickets").where("assignedTo.uid", "==", CEO_UID).where("status", "==", "inProcess").get();
  const out: { id: string; started: boolean; error?: string }[] = [];
  for (const d of snap.docs) {
    const t = d.data() as CeoTicket;
    if (t.kind !== "dev" || (await ceoTaskOf(t))) continue;
    if (Date.now() - ((t as { updatedAt?: FirebaseFirestore.Timestamp }).updatedAt?.toMillis() ?? 0) < 120_000) continue;
    if (dryRun) {
      out.push({ id: d.id, started: false });
      continue;
    }
    try {
      await requireKey();
      const raiser = (t as { raisedBy?: Person }).raisedBy ?? CEO_PERSON;
      await startCeo(d.ref, raiser);
      const started = !!(await ceoTaskOf((await d.ref.get()).data()));
      if (started) await d.ref.update({ sarviStartError: FieldValue.delete() });
      out.push({ id: d.id, started });
    } catch (err) {
      const error = String((err as { message?: string })?.message ?? err).slice(0, 300);
      if ((t as { sarviStartError?: string }).sarviStartError !== error) {
        await d.ref.update({ sarviStartError: error });
        await ceoSay(d.ref, `⚠ I could not start work on this ticket automatically: ${error}. Use Start to try again.`);
      }
      out.push({ id: d.id, started: false, error });
    }
  }
  return out;
}

/** Owner / super admin: run the check now (dryRun lists the tickets without starting them). */
export const startStuckTickets = callable<{ dryRun?: boolean }>(async (req) => {
  await requireMaster(req);
  return { dryRun: req.data.dryRun === true, tickets: await startStuckSarviTickets(req.data.dryRun === true) };
});

/** Every 10 minutes: Working tickets of Sarvi that have no Sarvi task get one (see `startStuckSarviTickets`). */
export const sweepStuckSarviTickets = onSchedule({ schedule: "every 10 minutes", region: "asia-south1", timeoutSeconds: 300 }, async () => {
  try {
    const r = await startStuckSarviTickets();
    if (r.length) logger.info("stuck Sarvi tickets", { r });
  } catch (err) {
    logger.warn("stuck Sarvi ticket sweep failed", { err });
  }
  // DEV-000252: the same 10-minute run repairs stuck and finished tickets (no extra scheduler job).
  await settleReleasedTickets().catch((err) => logger.warn("released ticket sweep failed", { err }));
  await repairDev000233().catch((err) => logger.warn("DEV-000233 status repair failed", { err }));
});

/**
 * DEV-000233 only (owner's yes): the ticket stayed Approved although its change was released. Moves it to Live, only when
 * its Sarvi task records the website as released; `onTicketMadeLive` then closes it if its APK choice allows. Nothing is
 * merged, built or deployed, and no other ticket is read or changed. Can be removed once the ticket is Live.
 */
export async function repairDev000233() {
  const ref = db.collection("tickets").doc("DEV-000233");
  const t = (await ref.get()).data();
  if (t?.status !== "approved") return;
  const task = await ceoTaskOf(t);
  // A recorded website release only (`liveAt`): "nothing to release" (`none`) does not show that anything went live.
  if (task && releaseOf(task as unknown as Record<string, unknown>).web === "live") await goLive(ref);
}

/** Comment attachments — Storage `tickets/{ticketId}/{uid}/{batch}/{file}`, max 5 (storage.rules sobat same). */
function commentFiles(v: unknown, ticketId: string, uid: string) {
  if (v == null) return [];
  if (!Array.isArray(v) || v.length > 5) fail("invalid-argument", "badComment");
  const prefix = `tickets/${ticketId}/${uid}/`;
  return (v as unknown[]).map((f) => {
    const x = (f ?? {}) as Record<string, unknown>;
    const path = String(x.path ?? "");
    if (!path.startsWith(prefix) || !/^[A-Za-z0-9]{6,40}\/[^/]{1,200}$/.test(path.slice(prefix.length))) fail("invalid-argument", "badComment");
    return { path, name: String(x.name ?? path.split("/").pop()).slice(0, 200), type: String(x.type ?? "").slice(0, 100), size: Math.max(0, Number(x.size) || 0) };
  });
}

/**
 * Comment save zalyavar: assignee ne comment kela ani ticket ajun Open asel tar
 * apoaap In Process (kaam suru). UAT / Closed / Hold / In Process la haat lavat nahi.
 */
export const addTicketComment = callable<{ id?: string; text?: string; mentions?: string[]; files?: unknown }>(async (req) => {
  const { ref, uid, by, kind, data, me } = await ticketFor(req, req.data.id, "view");
  const files = commentFiles(req.data.files, ref.id, uid);
  // Text is optional when files are attached.
  const text = files.length && !String(req.data.text ?? "").trim() ? "" : str(req.data.text, "badComment", 1, 2000);
  // Mention — fakt ha ticket pahu shaknare (itar gal).
  const wanted = Array.isArray(req.data.mentions)
    ? [...new Set(req.data.mentions.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 128))].slice(0, 20)
    : [];
  const people = wanted.length ? await db.getAll(...wanted.map((u) => db.collection("admins").doc(u))) : [];
  const mentions = people
    .filter((d) => d.exists && d.id !== uid && d.get("active") === true && canSee(d.id, d.data() as AdminDoc, kind, data))
    .map((d) => ({ uid: d.id, name: String(d.get("name") ?? "") }));
  await ref.collection("comments").add({ type: "comment", text, mentions, ...(files.length && { files }), by, at: now() });

  const started = await db.runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    const auto = cur.get("status") === "open" && (cur.get("assignedTo") as Person | null)?.uid === uid;
    tx.update(ref, auto ? { status: "inProcess" satisfies Status, updatedBy: by, updatedAt: now() } : { updatedAt: now() });
    return auto;
  });
  if (started) await log(ref, by, { type: "status", from: "open", to: "inProcess" });

  const quote = text ? `"${text.length > 120 ? `${text.slice(0, 120)}…` : text}"` : `${files.length} attachment(s)`;
  await notifyTicket({
    kind,
    id: ref.id,
    ticket: await readTicket(ref),
    by,
    headline: mentions.length ? "Ticket Comment" : "New Comment on Ticket",
    line: `${by.name} commented: ${quote}${started ? " (status → In Process)" : ""}`,
    personal: Object.fromEntries(mentions.map((m) => [m.uid, `${by.name} mentioned you: ${quote}`])),
  });
  // `@CEO …` — badal CEO la. Comment save zala ahe; CEO la pathavta ala nahi tar fakt log.
  const ceo = await ceoChanges(ref, me, by, text, wanted.includes(CEO_UID)).catch((err) => {
    logger.warn("ceo changes failed", { id: ref.id, err });
    return false;
  });
  return { ok: true, status: ceo || started ? "inProcess" : null, ceo };
});

/** Comment madhe `@mention` sathi — fakt ha ticket pahu shaknare active users (mi sodun). */
export const listTicketPeople = callable<{ id?: string }>(async (req) => {
  const { uid, kind, data, me } = await ticketFor(req, req.data.id, "view");
  const snap = await db.collection("admins").where("active", "==", true).get();
  // CEO Agent la mention = badal sanga (`@CEO …`).
  const ceo = (data.assignedTo as Person | null)?.uid === CEO_UID && canRunCeo(me) ? [CEO_PERSON] : [];
  const people = snap.docs
    .filter((d) => d.id !== uid && d.id !== CEO_UID && canSee(d.id, d.data() as AdminDoc, kind, data))
    .map((d) => person(d.id, d.data() as AdminDoc))
    .sort((a, b) => a.name.localeCompare(b.name));
  return [...ceo, ...people];
});

/** Assign karta yenare users — tya module cha "view" asnare active admins (Dev: `projectId` cha access asnare). */
export const listTicketAssignees = callable<{ kind?: string; projectId?: string }>(async (req) => {
  const kind = kindOf(req.data.kind);
  const { me } = await requirePerm(req, kind, "view");
  const projectId = typeof req.data.projectId === "string" ? req.data.projectId : "";
  const snap = await db.collection("admins").where("active", "==", true).get();
  // CEO Agent — yadit sagalyat var (fakt CEO chalavnaryala ani project CEO madhe asel tar).
  const ceo = kind === "dev" && canRunCeo(me) && (!projectId || !!(await ceoProjectFor(projectId))) ? [CEO_PERSON] : [];
  const people = snap.docs
    .filter((d) => {
      const a = d.data() as AdminDoc;
      // Sarvi is listed once, above — never a second row. DEV-000199: also skip an old admin doc called "CEO Agent" / "Sarvi".
      if (d.id === CEO_UID || /^(ceo[\s-]?agent|sarvi)$/i.test(String(a.name ?? "").trim())) return false;
      if (!hasModule(a, KINDS[kind].module, "view")) return false;
      return !projectId || projectOk(a, projectId);
    })
    .map((d) => person(d.id, d.data() as AdminDoc))
    .sort((a, b) => a.name.localeCompare(b.name));
  return [...ceo, ...people];
});

/**
 * Tickets list for everyone except Master (Client and Dev; `kind` defaults to "dev") — the server applies the scope
 * and returns only allowed tickets (Project Access first, then the Dev assign / raised rules).
 * Firestore rules deny a direct list query to non-Master users.
 */
export const listDevTickets = callable<{ kind?: string }>(async (req) => {
  const kind = req.data?.kind === undefined ? "dev" : kindOf(req.data.kind);
  const { uid, me } = await requirePerm(req, kind, "view");
  const col = db.collection("tickets").where("kind", "==", kind);
  const allowed = allowedProjectIds(me);
  let docs: FirebaseFirestore.QueryDocumentSnapshot[];
  if (allowed === null) {
    docs = (await col.orderBy("createdAt", "desc").limit(1000).get()).docs;
  } else if (kind === "client" || isSuperRole(me) || hasModule(me, "devTickets", "assign")) {
    // Allowed projects (`in` max 30 — chunks).
    const parts = await Promise.all(
      Array.from({ length: Math.ceil(allowed.length / 30) }, (_, i) => col.where("projectId", "in", allowed.slice(i * 30, i * 30 + 30)).limit(1000).get()),
    );
    docs = parts.flatMap((p) => p.docs);
  } else {
    const [mine, raised] = await Promise.all([
      col.where("assignedTo.uid", "==", uid).limit(1000).get(),
      col.where("raisedBy.uid", "==", uid).limit(1000).get(),
    ]);
    docs = [...new Map([...mine.docs, ...raised.docs].map((d) => [d.id, d])).values()];
  }
  const ms = (v: unknown) => (v && typeof (v as { toMillis?: () => number }).toMillis === "function" ? (v as { toMillis: () => number }).toMillis() : null);
  return docs
    .filter((d) => devVisible(uid, me, d.data()))
    .map((d) => {
      const x = d.data();
      return { ...x, id: d.id, createdAt: ms(x.createdAt), updatedAt: ms(x.updatedAt) };
    })
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
});
