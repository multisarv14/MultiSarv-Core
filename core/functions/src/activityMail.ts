/**
 * Activity email — every ticket event and every other Core create / update / delete goes to the owner.
 *
 * Runs on Firestore triggers, so it fires for ALL writers: web panel, mobile app, agents (Sarvi) and
 * Firebase console. A mail failure never touches the user's action (the trigger runs after the write).
 *
 * - Recipients are hard-coded below: they do not depend on any user's notification preferences.
 * - Digest: triggers only queue each activity in `activityQueue/{eventId}` (doc id = event id → no
 *   duplicates, retried by the platform). `sendActivityDigest` sends ONE email every 3 hours with
 *   everything queued; nothing queued → no email. A failed send stays queued for the next digest.
 * - Transport: the existing `SMTP_URL` secret (same one Garage Guru / invoices use). No new secret.
 */
import { logger } from "firebase-functions";
import { onDocumentCreated, onDocumentWritten } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { Timestamp } from "firebase-admin/firestore";
import nodemailer from "nodemailer";

import { SMTP_URL } from "./mail.js";
import { db, TEST } from "./shared.js";

export const ACTIVITY_TO = "ceomultisarv@gmail.com";
export const ACTIVITY_CC = ["r@multisarv.com", "m@multisarv.com"];
/** Only a sender override with a default — no new required setting (deploy must not block). */
// DEV-000222: sender display name is just "MultiSarv"; the address is unchanged.
const FROM = "MultiSarv <noreply@multisarv.com>";
const CORE_URL = "https://core.multisarv.com";

/**
 * Collections that never produce activity mail.
 *  - internal bookkeeping: counters, outbox, audit log, throttles
 *  - PENDING OWNER DECISION (very high volume, see report): chat, calls, automatic sync / webhook jobs,
 *    Sarvi's task engine (the ticket itself still mails on every status change).
 */
const SKIP = new Set([
  "activityQueue",
  "test_outbox",
  "auditLogs",
  "counters",
  "fin_counters",
  "garageguruResets",
  "garageguruResetQueue",
  "chats",
  "calls",
  "reg_syncRuns",
  "reg_activities",
  "reg_webhooks",
  "reg_resources",
  "ceoTasks",
  // Private notes about the CEO and the company — never mailed.
  "ceoMemory",
]);

/** Fields that change by themselves (device tokens, timestamps) — alone they are not an activity. */
const NOISE = new Set(["updatedAt", "pushTokens", "pushDevices", "lastSeen", "lastSeenAt", "lastLoginAt", "presence", "fcmToken", "sarviChat"]);

const KIND_LABEL: Record<string, string> = {
  tickets: "Ticket",
  admins: "Admin user",
  roles: "Role",
  projects: "Project",
  projectKeys: "Project key",
  coreNotices: "Notice",
  settings: "Settings",
  ceoProjects: "Sarvi project",
  ceoSettings: "Sarvi settings",
  ceoLessons: "Sarvi lesson",
  fin_clients: "Billing client",
  fin_invoices: "Invoice",
  fin_receipts: "Receipt",
  fin_plans: "Plan",
  fin_accounts: "Account",
  fin_entries: "Account entry",
  reg_integrations: "Registry integration",
  reg_mappings: "Registry mapping",
  reg_deployments: "Registry deployment",
};

const FIELD_LABEL: Record<string, string> = {
  title: "Title",
  description: "Description",
  status: "Status",
  priority: "Priority",
  module: "Module",
  projectId: "Project",
  assignedTo: "Assigned to",
  raisedBy: "Raised by",
  name: "Name",
  email: "Email",
  active: "Active",
  role: "Role",
  attachments: "Attachments",
};
const STATUS: Record<string, string> = {
  open: "Open",
  inProcess: "In Process",
  uat: "UAT - Testing",
  readyForApproval: "Ready for Approval",
  approved: "Approved",
  live: "Live",
  closed: "Closed",
  hold: "Hold",
};
const PRIORITY: Record<string, string> = { medium: "Medium", low: "Low", high: "High", critical: "Critical", showstopper: "Showstopper" };

type Doc = Record<string, unknown>;
interface Change {
  field: string;
  from: string;
  to: string;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** Date + time in IST, e.g. "11 Dec 2026, 03:42:10 pm IST". */
export function istNow(d = new Date()): string {
  const s = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true }).format(d);
  return `${s} IST`;
}

async function projectName(id: unknown): Promise<string> {
  const pid = String(id ?? "");
  if (!pid) return "—";
  if (pid === "multisarv") return "MultiSarv Core";
  const snap = await db.collection("projects").doc(pid).get().catch(() => null);
  return String(snap?.get("name") ?? pid);
}

/** Readable value for the old / new columns. */
function show(field: string, v: unknown): string {
  if (v === undefined || v === null || v === "") return "—";
  if (field === "status") return STATUS[String(v)] ?? String(v);
  if (field === "priority") return PRIORITY[String(v)] ?? String(v);
  if (v instanceof Timestamp) return istNow(v.toDate());
  if (typeof v === "object" && !Array.isArray(v)) {
    const o = v as Doc;
    if (typeof o.name === "string") return o.name; // Person {uid, name, email}
  }
  if (typeof v === "string") return cut(v, 600);
  return cut(JSON.stringify(v), 600);
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function diff(before: Doc, after: Doc): Change[] {
  const out: Change[] = [];
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (NOISE.has(key) || same(before[key], after[key])) continue;
    out.push({ field: FIELD_LABEL[key] ?? key, from: show(key, before[key]), to: show(key, after[key]) });
  }
  return out;
}

/** Person who did it, if the writer recorded it. Triggers do not see the signed-in user themselves. */
function actor(after: Doc | undefined, before: Doc | undefined): string {
  for (const d of [after, before]) {
    if (!d) continue;
    for (const k of ["updatedBy", "by", "createdBy"]) {
      const v = d[k];
      if (v && typeof v === "object" && typeof (v as Doc).name === "string") return String((v as Doc).name);
      if (typeof v === "string" && v) return v;
    }
    const raised = d.raisedBy as Doc | undefined;
    if (!before && raised && typeof raised.name === "string") return raised.name;
    if (typeof d.byName === "string" && d.byName) return d.byName;
  }
  return "Not recorded (system or console)";
}

function recordName(col: string, id: string, d: Doc | undefined): string {
  if (col === "tickets") return id; // DEV-000123 / CLT-000045
  for (const k of ["name", "title", "number", "recordTitle", "email", "label"]) {
    const v = d?.[k];
    if (typeof v === "string" && v) return cut(v, 120);
  }
  return id;
}

function linkFor(col: string, id: string, d: Doc | undefined): string {
  if (col === "tickets") return `${CORE_URL}${d?.kind === "client" ? "/client-tickets" : "/dev-tickets"}/${id}`;
  const paths: Record<string, string> = {
    fin_invoices: "/invoicing",
    fin_receipts: "/receipts",
    fin_clients: "/billing",
    fin_plans: "/billing",
    fin_accounts: "/accounts",
    fin_entries: "/accounts",
    admins: "/settings/users",
    roles: "/settings/roles",
    projects: `/projects/${id}`,
    settings: "/settings/company",
    coreNotices: "/notifications",
    ceoProjects: "/ceo",
    reg_integrations: "/registry/integrations",
    reg_mappings: "/registry",
    reg_deployments: "/registry",
  };
  if (col.startsWith("corp_")) return `${CORE_URL}/corporate`;
  return `${CORE_URL}${paths[col] ?? "/"}`;
}

/** What happened, in one headline. Tickets get the precise event names from the requirement. */
function headline(col: string, before: Doc | undefined, after: Doc | undefined, changes: Change[]): string {
  const label = KIND_LABEL[col] ?? col.replace(/^(fin|reg|corp)_/, "").replace(/_/g, " ");
  if (!before) return `${label} created`;
  if (!after) return `${label} deleted`;
  if (col !== "tickets") return `${label} ${changes.some((c) => c.field === "Status") ? "status changed" : "updated"}`;
  if (before.status !== after.status) {
    if (after.status === "closed") return "Ticket closed";
    if (before.status === "closed" || ((before.status === "uat" || before.status === "readyForApproval") && after.status === "inProcess")) return "Ticket reopened";
    return "Ticket status changed";
  }
  const a = (before.assignedTo as Doc | null)?.uid ?? null;
  const b = (after.assignedTo as Doc | null)?.uid ?? null;
  if (a !== b) return !b ? "Ticket unassigned" : !a ? "Ticket assigned" : "Ticket reassigned";
  if (before.priority !== after.priority) return "Ticket priority changed";
  if (changes.some((c) => c.field === "Attachments")) return "Ticket attachment added";
  return "Ticket edited";
}

interface Mail {
  subject: string;
  head: string;
  name: string;
  project: string;
  kind: string;
  who: string;
  link: string;
  changes: Change[];
}

/** One queued activity, stored in `activityQueue/{eventId}` until the next 3-hour digest. */
interface Queued extends Mail {
  status: "queued" | "sending" | "sent";
  at: Timestamp;
}

const MAX_ITEMS = 150;

/** One digest email (English): a section per activity, oldest first. Plain text + HTML. */
export function renderDigest(items: (Mail & { at: Date })[], from: Date, to: Date): { subject: string; text: string; html: string } {
  const shown = items.slice(0, MAX_ITEMS);
  const more = items.length - shown.length;
  const period = `${istNow(from)} – ${istNow(to)}`;
  const n = `${items.length} update${items.length === 1 ? "" : "s"}`;
  const subject = `[Core] Activity digest: ${n} (${istNow(to)})`;
  const text = [
    `Activity digest — ${n}`,
    `Period (IST): ${period}`,
    "",
    ...shown.flatMap((m, i) => [
      `${i + 1}. ${m.head} — ${m.name}`,
      `   Type: ${m.kind} | Project: ${m.project} | Done by: ${m.who} | When (IST): ${istNow(m.at)}`,
      ...m.changes.map((c) => `   - ${c.field}: ${c.from} → ${c.to}`),
      `   Open in Core: ${m.link}`,
      "",
    ]),
    more > 0 ? `… and ${more} more (open Core to see all).` : "",
  ].join("\n");
  const td = "padding:4px 8px;border-bottom:1px solid #e5e7eb;font-size:12px;vertical-align:top";
  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;max-width:720px;color:#111827">` +
    `<h2 style="margin:0 0 4px;font-size:18px">Activity digest — ${n}</h2>` +
    `<p style="margin:0 0 14px;font-size:12px;color:#6b7280">Period (IST): ${esc(period)}</p>` +
    shown
      .map(
        (m) =>
          `<div style="border:1px solid #e5e7eb;border-radius:8px;padding:10px 12px;margin:0 0 10px">` +
          `<div style="font-size:14px"><b>${esc(m.head)}</b> — ${esc(m.name)}</div>` +
          `<div style="font-size:12px;color:#6b7280;margin:2px 0 6px">${esc(m.kind)} · ${esc(m.project)} · by ${esc(m.who)} · ${esc(istNow(m.at))}</div>` +
          (m.changes.length
            ? `<table style="border-collapse:collapse;width:100%"><tr><td style="${td};color:#6b7280">Field</td><td style="${td};color:#6b7280">Old</td><td style="${td};color:#6b7280">New</td></tr>` +
              m.changes.map((c) => `<tr><td style="${td}">${esc(c.field)}</td><td style="${td}">${esc(c.from)}</td><td style="${td}"><b>${esc(c.to)}</b></td></tr>`).join("") +
              `</table>`
            : "") +
          `<div style="margin-top:6px"><a href="${esc(m.link)}" style="font-size:12px;color:#4f46e5">Open in Core</a></div></div>`,
      )
      .join("") +
    (more > 0 ? `<p style="font-size:12px">… and ${more} more (open Core to see all).</p>` : "") +
    `<p style="font-size:11px;color:#9ca3af">Automatic digest from Multisarv Core, sent every 3 hours only when something happened.</p></div>`;
  return { subject, text, html };
}

/**
 * Queue one activity. Doc id = Firestore event id, so a retry / duplicate delivery never queues twice.
 * A write failure is logged, not thrown (trigger retry is off).
 */
async function deliver(eventId: string, mail: Mail) {
  if (TEST) return; // test backend never mails
  const row: Queued = { ...mail, status: "queued", at: Timestamp.now() };
  try {
    await db.collection("activityQueue").doc(eventId).create(row);
  } catch (err) {
    if ((err as { code?: number }).code === 6) return; // 6 = ALREADY_EXISTS → duplicate delivery, ignore
    // Retry is off for the triggers: log the failure, never throw.
    logger.error("activity queue write failed", { eventId, err: cut(String((err as Error)?.message ?? err), 400) });
  }
}

/**
 * Every 3 hours (IST clock): ONE email with everything queued since the last digest.
 * Nothing queued → no email. Send fails → items go back to "queued" and go out in the next digest.
 */
// Deploying scheduled functions needs the Cloud Scheduler Admin role on the deploy service account.
export const sendActivityDigest = onSchedule(
  { schedule: "0 */3 * * *", timeZone: "Asia/Kolkata", region: "asia-south1", secrets: [SMTP_URL], timeoutSeconds: 300 },
  async () => {
    if (TEST) return;
    const snap = await db.collection("activityQueue").where("status", "==", "queued").limit(1000).get();
    if (snap.empty) return;
    const docs = snap.docs.sort((a, b) => (a.get("at") as Timestamp).toMillis() - (b.get("at") as Timestamp).toMillis());
    const setAll = async (status: string, extra: Doc = {}) => {
      for (let i = 0; i < docs.length; i += 400) {
        const batch = db.batch();
        docs.slice(i, i + 400).forEach((d) => batch.update(d.ref, { status, ...extra }));
        await batch.commit();
      }
    };
    // Claim first, so an overlapping run can never send the same items twice.
    await setAll("sending");
    const items = docs.map((d) => ({ ...(d.data() as Queued), at: (d.get("at") as Timestamp).toDate() }));
    try {
      const { subject, text, html } = renderDigest(items, items[0].at, new Date());
      await nodemailer.createTransport(SMTP_URL.value()).sendMail({ from: FROM, to: ACTIVITY_TO, cc: ACTIVITY_CC, subject, text, html });
      await setAll("sent", { sentAt: Timestamp.now() });
    } catch (err) {
      logger.error("activity digest failed — items stay queued for the next digest", { count: docs.length, err: cut(String((err as Error)?.message ?? err), 400) });
      await setAll("queued");
    }
  },
);

/** Every top-level document: tickets (all events) and every other module. */
export const mailCoreActivity = onDocumentWritten({ document: "{col}/{id}" }, async (event) => {
  const { col, id } = event.params;
  if (SKIP.has(col)) return;
  const before = event.data?.before.exists ? (event.data.before.data() as Doc) : undefined;
  const after = event.data?.after.exists ? (event.data.after.data() as Doc) : undefined;
  if (!before && !after) return;

  const changes = before && after ? diff(before, after) : [];
  if (before && after && !changes.length) return; // only updatedAt / device tokens moved
  const snapshot = (after ?? before)!;
  if (!before || !after) {
    // created / deleted: list the main fields so the mail is useful on its own
    for (const [k, v] of Object.entries(snapshot)) {
      if (NOISE.has(k) || k === "createdAt" || v === undefined || v === null || v === "") continue;
      if (/token|secret|password|key/i.test(k)) continue; // never mail credentials
      changes.push({ field: FIELD_LABEL[k] ?? k, from: before ? show(k, v) : "—", to: after ? show(k, v) : "—" });
      if (changes.length >= 12) break;
    }
  }

  const head = headline(col, before, after, changes);
  const name = recordName(col, id, snapshot);
  const title = col === "tickets" && typeof snapshot.title === "string" ? ` — ${cut(snapshot.title, 90)}` : "";
  await deliver(event.id, {
    subject: `[Core] ${head}: ${name}${title}`,
    head,
    name: col === "tickets" && snapshot.title ? `${name} — ${String(snapshot.title)}` : name,
    project: col === "tickets" ? await projectName(snapshot.projectId) : col === "projects" ? name : await projectName(snapshot.projectId),
    kind: col === "tickets" ? (snapshot.kind === "client" ? "Client ticket" : "Dev ticket") : (KIND_LABEL[col] ?? col),
    who: actor(after, before),
    link: linkFor(col, id, snapshot),
    changes,
  });
});

/** New ticket comment (status / assign / edit entries in the thread are already covered by the ticket diff). */
export const mailTicketComment = onDocumentCreated({ document: "tickets/{tid}/comments/{cid}" }, async (event) => {
  const c = event.data?.data() as Doc | undefined;
  // `fromChat`: the Sarvi chat copied into the ticket — one mail per old message would only be noise.
  if (!c || c.type !== "comment" || c.fromChat === true) return;
  const { tid } = event.params;
  const t = (await db.collection("tickets").doc(tid).get()).data() as Doc | undefined;
  const by = (c.by as Doc | undefined)?.name;
  await deliver(event.id, {
    subject: `[Core] Comment added: ${tid}${t?.title ? ` — ${cut(String(t.title), 90)}` : ""}`,
    head: "Comment added",
    name: t?.title ? `${tid} — ${String(t.title)}` : tid,
    project: await projectName(t?.projectId),
    kind: t?.kind === "client" ? "Client ticket" : "Dev ticket",
    who: typeof by === "string" ? by : "Not recorded",
    link: linkFor("tickets", tid, t),
    changes: [{ field: "Comment", from: "—", to: cut(String(c.text ?? ""), 1500) }],
  });
});
