/**
 * Finance — Billing, Invoicing, Receipts, Accounts (master panel, fakt super admin).
 *
 * Collections (`fin_*`) la client la thet access nahi (rules madhe default deny) — sagle ya
 * callables madhun. Paise paise (paisa) madhe nahi, rupaye 2 decimal madhe; pratyek hishob
 * `round2` ne.
 *
 *   fin_clients   billing party (project shi jodleli): GSTIN, state (IGST ki CGST+SGST)
 *   fin_invoices  draft → issued (number milto) → paid / partial; cancelled. Overdue = derived.
 *                 DEV-000267: `kind` = invoice (default, old docs) / proforma (PI) / quotation (QUO). Quotation →
 *                 one button → proforma draft. Receipt on a proforma makes a paid invoice for exactly that amount.
 *   fin_receipts  payment; invoice cha `paid` vadhavto; account dila tar Accounts madhe income entry
 *   fin_plans     Billing: project / client cha recurring plan → "Generate invoice" draft banavto
 *   fin_accounts  bank / cash (opening balance)
 *   fin_entries   income / expense (manual, kinva receipt madhun aapoaap)
 *   fin_counters  number series: `${series}-${fy}` (INV/2026-27/0001)
 *   fin_services  DEV-000269: own services list (name, SAC, default rate, unit) picked into invoice lines
 */
import { HttpsError } from "firebase-functions/v2/https";
import nodemailer from "nodemailer";

import { canTakePayment, docTitle, isRevenue, kindOf, partInvoice, SERIES, statusAfterPay, unbill, type DocKind } from "./finDocs.js";
import { isSac, SERVICE_SEED, SERVICE_UNITS } from "./finServices.js";
import { computeShares } from "./techShare.js";
import { SMTP_URL } from "./mail.js";
import { audit, callable, db, fail, now, requireSuper, TEST, testOutbox } from "./shared.js";

type Doc = Record<string, unknown>;
type Row = Doc & { id: string };
type By = Awaited<ReturnType<typeof requireSuper>>;

const C = {
  clients: db.collection("fin_clients"),
  invoices: db.collection("fin_invoices"),
  receipts: db.collection("fin_receipts"),
  plans: db.collection("fin_plans"),
  accounts: db.collection("fin_accounts"),
  entries: db.collection("fin_entries"),
  counters: db.collection("fin_counters"),
  services: db.collection("fin_services"),
};
const LOAD = 5000;
/** Invoice mail cha sender address (naav = Company Profile cha naav). */
const FROM_ADDR = "no-reply@multisarv.com";

// ── Validation ───────────────────────────────────────────────────────

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
/** Chukicha field — panel `details.field` varun field cha naav dakhavto. */
const bad = (field: string): never => {
  throw new HttpsError("invalid-argument", "core.err.finBadField", { field });
};

function text(v: unknown, field: string, max: number, required = false): string {
  const s = typeof v === "string" ? v.trim() : v == null ? "" : bad(field);
  if ((required && !s) || s.length > max) bad(field);
  return s;
}
function amount(v: unknown, field: string, { min = 0, max = 1e10, allowZero = true } = {}): number {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || n < min || n > max || (!allowZero && n === 0)) bad(field);
  return round2(n as number);
}
function ymd(v: unknown, field: string, required = true): string | null {
  if ((v == null || v === "") && !required) return null;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) bad(field);
  return v as string;
}
function oneOf<T extends string>(v: unknown, list: readonly T[], field: string): T {
  if (typeof v !== "string" || !list.includes(v as T)) bad(field);
  return v as T;
}
const idOf = (v: unknown, field = "id") => (typeof v === "string" && /^[\w-]{1,64}$/.test(v) ? v : bad(field));
const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ── Dates (IST) / FY ─────────────────────────────────────────────────

const todayIst = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
/** "2026-05-10" → "2026-27" (Indian FY: April–March). */
export function fyOf(d: string): string {
  const [y, m] = d.split("-").map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}
function addCycle(d: string, cycle: Cycle): string {
  const months = { monthly: 1, quarterly: 3, halfYearly: 6, yearly: 12 }[cycle];
  const [y, m, day] = d.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(day, last));
  return t.toISOString().slice(0, 10);
}
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

const ts = (v: unknown) => (v && typeof v === "object" && "toDate" in v ? (v as { toDate(): Date }).toDate().toISOString() : null);
const ser = (id: string, d: Doc) => ({ id, ...d, createdAt: ts(d.createdAt), updatedAt: ts(d.updatedAt), issuedAt: ts(d.issuedAt), sentAt: ts(d.sentAt), cancelledAt: ts(d.cancelledAt) });

async function all(col: FirebaseFirestore.CollectionReference) {
  const snap = await col.limit(LOAD).get();
  return snap.docs.map((d) => ser(d.id, d.data()) as Row);
}

/** Series number transaction madhe: INV/2026-27/0001. */
async function nextNumber(tx: FirebaseFirestore.Transaction, series: "INV" | "PI" | "QUO" | "RCT", date: string) {
  const fy = fyOf(date);
  const ref = C.counters.doc(`${series}-${fy}`);
  const n = ((await tx.get(ref)).get("next") as number | undefined) ?? 1;
  return { ref, n, number: `${series}/${fy}/${String(n).padStart(4, "0")}` };
}

const log = (by: By, action: string, id: string, extra: object = {}) => audit(by, action, { uid: id }, extra);

// ── Seller (Company Profile) ─────────────────────────────────────────

/**
 * Who issues the invoice. DEV-000268: brand / contact / GST / office address from `settings/company` (Founder Hub →
 * Company Profile → Brand & contact), legal name / CIN / registered office from the legal record (`corp_company/profile`).
 * `legalName` falls back to the marketing name while the legal part is not filled.
 */
async function seller() {
  const [snap, corp] = await Promise.all([db.collection("settings").doc("company").get(), db.collection("corp_company").doc("profile").get()]);
  const s = snap.data() ?? {};
  const l = corp.data() ?? {};
  const gstin = String(s.gstin ?? "").toUpperCase();
  return {
    name: String(s.name ?? ""),
    legalName: String(l.name ?? "").trim() || String(s.name ?? ""),
    cin: String(l.cin ?? ""),
    registeredAddress: String(l.registeredAddress ?? ""),
    gstin,
    pan: String(s.pan ?? ""),
    address: [s.address, s.city, s.state, s.pincode].filter(Boolean).join(", "),
    state: String(s.state ?? ""),
    stateCode: GSTIN.test(gstin) ? gstin.slice(0, 2) : "",
    email: String(s.email ?? ""),
    phone: String(s.phone ?? ""),
  };
}

// ── Clients ──────────────────────────────────────────────────────────

function parseClient(d: Doc) {
  const gstin = text(d.gstin, "gstin", 15).toUpperCase();
  if (gstin && !GSTIN.test(gstin)) bad("gstin");
  const email = text(d.email, "email", 120);
  if (email && !EMAIL.test(email)) bad("email");
  const stateCode = gstin ? gstin.slice(0, 2) : text(d.stateCode, "stateCode", 2);
  if (stateCode && !/^\d{2}$/.test(stateCode)) bad("stateCode");
  return {
    name: text(d.name, "name", 120, true),
    projectId: text(d.projectId, "projectId", 64),
    gstin,
    stateCode,
    state: text(d.state, "state", 60),
    address: text(d.address, "address", 400),
    email,
    phone: text(d.phone, "phone", 20),
    contact: text(d.contact, "contact", 80),
    active: d.active !== false,
  };
}

export const finClients = callable(async (req) => {
  await requireSuper(req);
  return (await all(C.clients)).sort((a, b) => String(a.name).localeCompare(String(b.name)));
});

export const finSaveClient = callable<{ id?: string | null; data?: Doc }>(async (req) => {
  const by = await requireSuper(req);
  const data = parseClient(req.data.data ?? {});
  if (req.data.id) {
    const ref = C.clients.doc(idOf(req.data.id));
    if (!(await ref.get()).exists) fail("not-found", "finNotFound");
    await ref.update({ ...data, updatedAt: now(), updatedBy: by.uid });
    await log(by, "finClientEdit", ref.id, { name: data.name });
    return { id: ref.id };
  }
  const ref = await C.clients.add({ ...data, createdAt: now(), createdBy: by.uid, updatedAt: now() });
  await log(by, "finClientAdd", ref.id, { name: data.name });
  return { id: ref.id };
});

// ── Invoices ─────────────────────────────────────────────────────────

/** accepted / declined are for quotations only. */
export const INVOICE_STATUS = ["draft", "issued", "partial", "paid", "cancelled", "accepted", "declined"] as const;
type InvoiceStatus = (typeof INVOICE_STATUS)[number];
const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28, 40] as const;

interface Line {
  description: string;
  sac: string;
  qty: number;
  rate: number;
  gstRate: number;
  taxable: number;
  tax: number;
}

/** Lines + kar: client cha state seller sarkha (kinva mahit nahi) → CGST+SGST, nahitar IGST. */
export function computeInvoice(rawLines: unknown, sellerState: string, clientState: string) {
  if (!Array.isArray(rawLines) || rawLines.length === 0 || rawLines.length > 100) bad("lines");
  const lines: Line[] = (rawLines as Doc[]).map((l, i) => {
    const qty = amount(l.qty, `lines.${i}.qty`, { max: 1e7, allowZero: false });
    const rate = amount(l.rate, `lines.${i}.rate`);
    const gstRate = Number(l.gstRate ?? 18);
    if (!GST_RATES.includes(gstRate as (typeof GST_RATES)[number])) bad(`lines.${i}.gstRate`);
    const taxable = round2(qty * rate);
    return {
      description: text(l.description, `lines.${i}.description`, 300, true),
      sac: text(l.sac, `lines.${i}.sac`, 10),
      qty,
      rate,
      gstRate,
      taxable,
      tax: round2((taxable * gstRate) / 100),
    };
  });
  const interState = !!sellerState && !!clientState && sellerState !== clientState;
  const subtotal = round2(lines.reduce((s, l) => s + l.taxable, 0));
  const tax = round2(lines.reduce((s, l) => s + l.tax, 0));
  const igst = interState ? tax : 0;
  const cgst = interState ? 0 : round2(tax / 2);
  const sgst = interState ? 0 : round2(tax - cgst);
  const exact = round2(subtotal + tax);
  const total = Math.round(exact);
  return { lines, interState, subtotal, cgst, sgst, igst, tax, roundOff: round2(total - exact), total };
}

/** Overdue / balance — stored status varun (overdue kadhi save hot nahi, aajchya tarkhevar). */
function decorateInvoice(inv: Row, today = todayIst()): Row & { balance: number; overdue: boolean } {
  const total = Number(inv.total ?? 0);
  const paid = Number(inv.paid ?? 0);
  const st = inv.status as InvoiceStatus;
  const open = st === "issued" || st === "partial";
  return { ...inv, kind: kindOf(inv.kind), balance: round2(total - paid), overdue: open && !!inv.dueDate && String(inv.dueDate) < today };
}

async function loadClient(id: string) {
  const snap = await C.clients.doc(idOf(id, "clientId")).get();
  if (!snap.exists) bad("clientId");
  return { id: snap.id, ...(snap.data() as ReturnType<typeof parseClient>) };
}

async function invoiceBody(d: Doc) {
  const client = await loadClient(d.clientId as string);
  const s = await seller();
  const date = ymd(d.date, "date")!;
  const dueDate = ymd(d.dueDate, "dueDate", false) ?? addDays(date, 15);
  if (dueDate < date) bad("dueDate");
  return {
    clientId: client.id,
    client: { name: client.name, gstin: client.gstin, address: client.address, state: client.state, stateCode: client.stateCode, email: client.email },
    projectId: text(d.projectId, "projectId", 64) || client.projectId,
    date,
    dueDate,
    notes: text(d.notes, "notes", 2000),
    terms: text(d.terms, "terms", 2000),
    ...computeInvoice(d.lines, s.stateCode, client.stateCode),
  };
}

export const finInvoices = callable(async (req) => {
  await requireSuper(req);
  const today = todayIst();
  return (await all(C.invoices)).map((i) => decorateInvoice(i, today)).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.number ?? "").localeCompare(String(a.number ?? "")));
});

export const finInvoice = callable<{ id?: string }>(async (req) => {
  await requireSuper(req);
  const snap = await C.invoices.doc(idOf(req.data.id)).get();
  if (!snap.exists) fail("not-found", "finNotFound");
  const proforma = kindOf(snap.get("kind")) === "proforma";
  // A proforma's receipts point at the invoice each one made, so they are found by proformaId.
  const [receipts, made] = await Promise.all([
    C.receipts.where(proforma ? "proformaId" : "invoiceId", "==", snap.id).get(),
    proforma ? C.invoices.where("proformaId", "==", snap.id).get() : null,
  ]);
  return {
    invoice: decorateInvoice(ser(snap.id, snap.data()!) as Row),
    receipts: receipts.docs.map((r) => ser(r.id, r.data())).sort((a, b) => String((b as Doc).date).localeCompare(String((a as Doc).date))),
    made: (made?.docs ?? []).map((d) => decorateInvoice(ser(d.id, d.data()) as Row)).sort((a, b) => String(a.number ?? "").localeCompare(String(b.number ?? ""))),
    seller: await seller(),
  };
});

/** Navin draft kinva draft badal. Issue zalela invoice badlat nahi (cancel karun navin). */
export const finSaveInvoice = callable<{ id?: string | null; data?: Doc }>(async (req) => {
  const by = await requireSuper(req);
  const body = await invoiceBody(req.data.data ?? {});
  if (req.data.id) {
    const ref = C.invoices.doc(idOf(req.data.id));
    const cur = await ref.get();
    if (!cur.exists) fail("not-found", "finNotFound");
    if (cur.get("status") !== "draft") fail("failed-precondition", "finNotDraft");
    await ref.update({ ...body, updatedAt: now(), updatedBy: by.uid });
    await log(by, "finInvoiceEdit", ref.id, { total: body.total });
    return { id: ref.id };
  }
  const ref = await C.invoices.add({
    ...body,
    kind: kindOf(req.data.data?.kind),
    number: null,
    status: "draft" satisfies InvoiceStatus,
    paid: 0,
    planId: null,
    createdAt: now(),
    createdBy: by.uid,
    updatedAt: now(),
  });
  await log(by, "finInvoiceAdd", ref.id, { total: body.total });
  return { id: ref.id };
});

/** Draft → issued: number series madhun (FY invoice tarkhevarun), gap nahi. */
async function issue(id: string, by: By) {
  const ref = C.invoices.doc(id);
  return db.runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    if (!cur.exists) fail("not-found", "finNotFound");
    if (cur.get("status") !== "draft") return cur.get("number") as string;
    const { ref: cref, n, number } = await nextNumber(tx, SERIES[kindOf(cur.get("kind"))], cur.get("date"));
    tx.set(cref, { next: n + 1 }, { merge: true });
    tx.update(ref, { status: "issued", number, issuedAt: now(), issuedBy: by.uid, updatedAt: now() });
    return number;
  });
}

const DUE_LABEL: Record<DocKind, string> = { invoice: "Due", proforma: "Pay by", quotation: "Valid until" };
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const inr = (n: unknown) => `₹${Number(n ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function invoiceEmail(inv: Doc, s: Awaited<ReturnType<typeof seller>>) {
  const c = inv.client as Doc;
  const rows = (inv.lines as Line[])
    .map((l) => `<tr><td style="padding:6px;border-bottom:1px solid #eee">${esc(l.description)}</td><td style="padding:6px;border-bottom:1px solid #eee;text-align:right">${l.qty}</td><td style="padding:6px;border-bottom:1px solid #eee;text-align:right">${inr(l.rate)}</td><td style="padding:6px;border-bottom:1px solid #eee;text-align:right">${l.gstRate}%</td><td style="padding:6px;border-bottom:1px solid #eee;text-align:right">${inr(l.taxable)}</td></tr>`)
    .join("");
  const kind = kindOf(inv.kind);
  const tax = Number(inv.tax ?? 0) === 0 ? "" : inv.interState ? `<tr><td>IGST</td><td style="text-align:right">${inr(inv.igst)}</td></tr>` : `<tr><td>CGST</td><td style="text-align:right">${inr(inv.cgst)}</td></tr><tr><td>SGST</td><td style="text-align:right">${inr(inv.sgst)}</td></tr>`;
  return `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;max-width:680px">
<h2 style="margin:0">${esc(s.legalName)}</h2><p style="margin:2px 0;color:#666">${s.registeredAddress ? `Registered office: ${esc(s.registeredAddress)}<br>` : ""}${esc(s.address)}${s.cin ? `<br>CIN ${esc(s.cin)}` : ""}${s.gstin ? `<br>GSTIN ${esc(s.gstin)}` : ""}</p>
<h3 style="margin:20px 0 4px">${docTitle(kind, !!s.gstin)} ${esc(inv.number)}</h3>
<p style="margin:0">Date ${esc(inv.date)} · ${DUE_LABEL[kind]} ${esc(inv.dueDate)}</p>
<p style="margin:12px 0 0"><b>Bill to</b><br>${esc(c.name)}<br>${esc(c.address)}${c.gstin ? `<br>GSTIN ${esc(c.gstin)}` : ""}</p>
<table style="width:100%;border-collapse:collapse;margin-top:16px"><tr style="background:#f5f5f5"><th style="padding:6px;text-align:left">Item</th><th style="padding:6px;text-align:right">Qty</th><th style="padding:6px;text-align:right">Rate</th><th style="padding:6px;text-align:right">GST</th><th style="padding:6px;text-align:right">Amount</th></tr>${rows}</table>
<table style="margin:12px 0 0 auto;min-width:240px"><tr><td>Subtotal</td><td style="text-align:right">${inr(inv.subtotal)}</td></tr>${tax}<tr><td>Round off</td><td style="text-align:right">${inr(inv.roundOff)}</td></tr><tr><td><b>Total</b></td><td style="text-align:right"><b>${inr(inv.total)}</b></td></tr></table>
${kind === "proforma" ? `<p style="margin-top:16px;color:#666">This is a proforma invoice, not a tax invoice. An invoice is issued for each payment received.</p>` : ""}${inv.notes ? `<p style="margin-top:16px">${esc(inv.notes)}</p>` : ""}${inv.terms ? `<p style="color:#666;font-size:12px">${esc(inv.terms)}</p>` : ""}
</div>`;
}

export const finInvoiceAction = callable<{ id?: string; action?: string; to?: string; reason?: string }>(async (req) => {
  const by = await requireSuper(req);
  const id = idOf(req.data.id);
  const action = oneOf(req.data.action, ["issue", "send", "cancel", "delete", "convert", "decline"] as const, "action");
  const ref = C.invoices.doc(id);
  const cur = await ref.get();
  if (!cur.exists) fail("not-found", "finNotFound");
  const status = cur.get("status") as InvoiceStatus;
  const kind = kindOf(cur.get("kind"));

  // DEV-000267: quotation → proforma (draft, same client and items) once the client agrees.
  if (action === "convert") {
    if (kind !== "quotation") fail("failed-precondition", "finNotQuote");
    if (status === "accepted") return { ok: true, proformaId: cur.get("convertedTo") as string };
    if (status !== "draft" && status !== "issued") fail("failed-precondition", "finQuoteClosed");
    const number = await issue(id, by);
    const q = cur.data()!;
    const date = todayIst();
    const pf = C.invoices.doc();
    const batch = db.batch();
    batch.set(pf, {
      kind: "proforma" satisfies DocKind,
      clientId: q.clientId,
      client: q.client,
      projectId: q.projectId ?? "",
      date,
      dueDate: addDays(date, 15),
      notes: q.notes ?? "",
      terms: q.terms ?? "",
      lines: q.lines,
      interState: q.interState,
      subtotal: q.subtotal,
      cgst: q.cgst,
      sgst: q.sgst,
      igst: q.igst,
      tax: q.tax,
      roundOff: q.roundOff,
      total: q.total,
      number: null,
      status: "draft" satisfies InvoiceStatus,
      paid: 0,
      billed: [],
      planId: null,
      quoteId: id,
      quoteNumber: number,
      createdAt: now(),
      createdBy: by.uid,
      updatedAt: now(),
    });
    batch.update(ref, { status: "accepted", convertedTo: pf.id, acceptedAt: now(), acceptedBy: by.uid, updatedAt: now() });
    await batch.commit();
    await log(by, "finQuoteConvert", id, { number, proformaId: pf.id });
    return { ok: true, number, proformaId: pf.id };
  }
  if (action === "decline") {
    if (kind !== "quotation") fail("failed-precondition", "finNotQuote");
    if (status !== "issued") fail("failed-precondition", "finQuoteClosed");
    await ref.update({ status: "declined", cancelReason: text(req.data.reason, "reason", 300), declinedAt: now(), declinedBy: by.uid, updatedAt: now() });
    await log(by, "finQuoteDecline", id);
    return { ok: true };
  }

  if (action === "delete") {
    if (status !== "draft") fail("failed-precondition", "finNotDraft");
    await ref.delete();
    await log(by, "finInvoiceDelete", id);
    return { ok: true };
  }
  if (action === "cancel") {
    if (status === "cancelled") return { ok: true };
    if (status === "accepted") fail("failed-precondition", "finQuoteClosed");
    if (Number(cur.get("paid") ?? 0) > 0) fail("failed-precondition", "finHasReceipts");
    await ref.update({ status: "cancelled", cancelReason: text(req.data.reason, "reason", 300), cancelledAt: now(), cancelledBy: by.uid, updatedAt: now() });
    await log(by, "finInvoiceCancel", id);
    return { ok: true };
  }
  if (status === "cancelled") fail("failed-precondition", "finCancelled");
  const number = await issue(id, by);
  if (action === "issue") {
    await log(by, "finInvoiceIssue", id, { number });
    return { ok: true, number };
  }
  // send: email client la (HTML invoice). Pratyek send `sentAt` / `sentTo` madhe.
  const to = text(req.data.to, "to", 120) || String((cur.get("client") as Doc)?.email ?? "");
  if (!EMAIL.test(to)) fail("failed-precondition", "finNoEmail");
  const inv = (await ref.get()).data()!;
  const s = await seller();
  if (TEST) await testOutbox("email", { to, subject: `${docTitle(kindOf(cur.get("kind")), true)} ${number}`, invoiceId: id });
  else await nodemailer.createTransport(SMTP_URL.value()).sendMail({
    // DEV-000222: sender display name is just "MultiSarv" (was the seller's company name); the address is unchanged.
    from: `MultiSarv <${FROM_ADDR}>`,
    replyTo: s.email || undefined,
    to,
    subject: `${docTitle(kindOf(inv.kind), !!s.gstin).replace("Tax Invoice", "Invoice")} ${inv.number} from ${s.legalName || "MultiSarv"} – ${inr(inv.total)}`,
    html: invoiceEmail(inv, s),
  });
  await ref.update({ sentAt: now(), sentTo: to, updatedAt: now() });
  await log(by, "finInvoiceSend", id, { number, to });
  return { ok: true, number, to };
}, [SMTP_URL]);

/** DEV-000268: the issuer block for printing a receipt (the invoice print gets it with finInvoice). */
export const finSeller = callable(async (req) => {
  await requireSuper(req);
  return seller();
});

// ── Receipts ─────────────────────────────────────────────────────────

const MODES = ["upi", "bank", "cash", "cheque", "card", "other"] as const;

export const finReceipts = callable(async (req) => {
  await requireSuper(req);
  return (await all(C.receipts)).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.number).localeCompare(String(a.number)));
});

/**
 * Payment nond: invoice dila tar tyacha balance paryantach, ani invoice `partial` / `paid`.
 * Account dila tar Accounts madhe income entry (receipt shi jodleli) — ekach transaction.
 */
export const finSaveReceipt = callable<{ data?: Doc }>(async (req) => {
  const by = await requireSuper(req);
  const d = req.data.data ?? {};
  const date = ymd(d.date, "date")!;
  const amt = amount(d.amount, "amount", { allowZero: false });
  const mode = oneOf(d.mode, MODES, "mode");
  const reference = text(d.reference, "reference", 80);
  const notes = text(d.notes, "notes", 500);
  const invoiceId = d.invoiceId ? idOf(d.invoiceId, "invoiceId") : null;
  const accountId = d.accountId ? idOf(d.accountId, "accountId") : null;

  const ref = C.receipts.doc();
  const out = await db.runTransaction(async (tx) => {
    let clientId = "";
    let client: Doc = {};
    let projectId = text(d.projectId, "projectId", 64);
    let invoiceNumber: string | null = null;
    const invRef = invoiceId ? C.invoices.doc(invoiceId) : null;
    const inv = invRef ? await tx.get(invRef) : null;
    const acc = accountId ? await tx.get(C.accounts.doc(accountId)) : null;
    if (acc && !acc.exists) bad("accountId");
    let proforma: FirebaseFirestore.DocumentSnapshot | null = null;
    if (inv) {
      if (!inv.exists) bad("invoiceId");
      if (!canTakePayment({ kind: inv.get("kind"), status: inv.get("status") })) fail("failed-precondition", "finNotOpen");
      const balance = round2(Number(inv.get("total")) - Number(inv.get("paid") ?? 0));
      if (amt > balance) fail("invalid-argument", "finOverpay");
      clientId = inv.get("clientId");
      client = inv.get("client");
      projectId = inv.get("projectId") || projectId;
      invoiceNumber = inv.get("number");
      if (kindOf(inv.get("kind")) === "proforma") proforma = inv;
    } else {
      const c = await tx.get(C.clients.doc(idOf(d.clientId, "clientId")));
      if (!c.exists) bad("clientId");
      clientId = c.id;
      client = { name: c.get("name"), gstin: c.get("gstin") ?? "" };
      projectId = projectId || c.get("projectId") || "";
    }
    const { ref: cref, n, number } = await nextNumber(tx, "RCT", date);
    // DEV-000267: a payment on a proforma makes its own invoice for exactly this amount (read the INV counter now,
    // before any write in this transaction).
    const invNo = proforma ? await nextNumber(tx, "INV", date) : null;
    tx.set(cref, { next: n + 1 }, { merge: true });
    let proformaId: string | null = null;
    let proformaNumber: string | null = null;
    let linkedInvoiceId = invoiceId;
    if (proforma && invRef && invNo) {
      const pf = proforma.data()!;
      const part = partInvoice(
        { number: String(pf.number), lines: pf.lines as Line[], interState: !!pf.interState, total: Number(pf.total), paid: Number(pf.paid ?? 0) },
        (pf.billed as number[] | undefined) ?? [],
        amt,
      );
      const paid = round2(Number(pf.paid ?? 0) + amt);
      tx.update(invRef, { paid, billed: part.billed, status: statusAfterPay(paid, Number(pf.total)), updatedAt: now() });
      tx.set(invNo.ref, { next: invNo.n + 1 }, { merge: true });
      const made = C.invoices.doc();
      const { billed: _b, partTaxable, ...amounts } = part;
      tx.set(made, {
        kind: "invoice" satisfies DocKind,
        clientId: pf.clientId,
        client: pf.client,
        projectId: pf.projectId ?? "",
        date,
        dueDate: date,
        notes: `Against Proforma ${pf.number}: received ${inr(amt)} of ${inr(pf.total)} by receipt ${number}.`,
        terms: pf.terms ?? "",
        ...amounts,
        number: invNo.number,
        status: "paid" satisfies InvoiceStatus,
        paid: amt,
        planId: null,
        proformaId: invRef.id,
        proformaNumber: pf.number,
        proformaLines: partTaxable,
        receiptId: ref.id,
        issuedAt: now(),
        issuedBy: by.uid,
        createdAt: now(),
        createdBy: by.uid,
        updatedAt: now(),
      });
      proformaId = invRef.id;
      proformaNumber = String(pf.number);
      linkedInvoiceId = made.id;
      invoiceNumber = invNo.number;
    } else if (inv && invRef) {
      const paid = round2(Number(inv.get("paid") ?? 0) + amt);
      tx.update(invRef, { paid, status: paid >= Number(inv.get("total")) ? "paid" : "partial", updatedAt: now() });
    }
    const entryId = accountId ? C.entries.doc().id : null;
    tx.set(ref, {
      number,
      date,
      amount: amt,
      mode,
      reference,
      notes,
      invoiceId: linkedInvoiceId,
      invoiceNumber,
      proformaId,
      proformaNumber,
      clientId,
      client: { name: client.name ?? "", gstin: client.gstin ?? "" },
      projectId,
      accountId,
      entryId,
      status: "active",
      createdAt: now(),
      createdBy: by.uid,
    });
    if (entryId) {
      tx.set(C.entries.doc(entryId), {
        type: "income",
        date,
        amount: amt,
        accountId,
        projectId,
        category: "Sales / Invoice receipts",
        description: `Receipt ${number}${invoiceNumber ? ` for ${invoiceNumber}` : ""}${proformaNumber ? ` (Proforma ${proformaNumber})` : ""} – ${client.name ?? ""}`,
        source: "receipt",
        receiptId: ref.id,
        createdAt: now(),
        createdBy: by.uid,
      });
    }
    return { number, invoiceNumber: proformaId ? invoiceNumber : null };
  });
  await log(by, "finReceiptAdd", ref.id, { number: out.number, amount: amt, invoiceId, madeInvoice: out.invoiceNumber });
  return { id: ref.id, number: out.number, invoiceNumber: out.invoiceNumber };
});

/** Receipt radd: invoice cha paid kami, Accounts entry kadhto. Number tasach rahto (series madhe gap nahi). */
export const finCancelReceipt = callable<{ id?: string; reason?: string }>(async (req) => {
  const by = await requireSuper(req);
  const ref = C.receipts.doc(idOf(req.data.id));
  const reason = text(req.data.reason, "reason", 300, true);
  await db.runTransaction(async (tx) => {
    const r = await tx.get(ref);
    if (!r.exists) fail("not-found", "finNotFound");
    if (r.get("status") === "cancelled") return;
    const invRef = r.get("invoiceId") ? C.invoices.doc(r.get("invoiceId")) : null;
    const inv = invRef ? await tx.get(invRef) : null;
    // DEV-000267: a receipt on a proforma — cancel the invoice it made and put the amount back on the proforma.
    const pfRef = r.get("proformaId") ? C.invoices.doc(r.get("proformaId")) : null;
    const pf = pfRef ? await tx.get(pfRef) : null;
    if (pfRef && pf?.exists) {
      const paid = Math.max(0, round2(Number(pf.get("paid") ?? 0) - Number(r.get("amount"))));
      tx.update(pfRef, {
        paid,
        billed: unbill((pf.get("billed") as number[] | undefined) ?? [], (inv?.get("proformaLines") as number[] | undefined) ?? []),
        status: statusAfterPay(paid, Number(pf.get("total"))),
        updatedAt: now(),
      });
      if (inv?.exists && invRef) tx.update(invRef, { status: "cancelled", cancelReason: `Receipt ${r.get("number")} cancelled: ${reason}`, cancelledAt: now(), cancelledBy: by.uid, updatedAt: now() });
    } else if (inv?.exists && invRef) {
      const paid = Math.max(0, round2(Number(inv.get("paid") ?? 0) - Number(r.get("amount"))));
      tx.update(invRef, { paid, status: paid === 0 ? "issued" : "partial", updatedAt: now() });
    }
    if (r.get("entryId")) tx.delete(C.entries.doc(r.get("entryId")));
    tx.update(ref, { status: "cancelled", cancelReason: reason, cancelledAt: now(), cancelledBy: by.uid });
  });
  await log(by, "finReceiptCancel", ref.id, { reason });
  return { ok: true };
});

// ── Billing (plans) ──────────────────────────────────────────────────

const CYCLES = ["monthly", "quarterly", "halfYearly", "yearly"] as const;
type Cycle = (typeof CYCLES)[number];

function parsePlan(d: Doc) {
  return {
    name: text(d.name, "name", 120, true),
    clientId: idOf(d.clientId, "clientId"),
    projectId: text(d.projectId, "projectId", 64),
    description: text(d.description, "description", 300),
    sac: text(d.sac, "sac", 10),
    amount: amount(d.amount, "amount", { allowZero: false }),
    gstRate: Number(d.gstRate ?? 18),
    cycle: oneOf(d.cycle, CYCLES, "cycle"),
    startDate: ymd(d.startDate, "startDate")!,
    nextBillDate: ymd(d.nextBillDate ?? d.startDate, "nextBillDate")!,
    dueDays: amount(d.dueDays ?? 15, "dueDays", { max: 365 }),
    status: oneOf(d.status ?? "active", ["active", "paused", "cancelled"] as const, "status"),
  };
}

export const finPlans = callable(async (req) => {
  await requireSuper(req);
  return (await all(C.plans)).sort((a, b) => String(a.nextBillDate).localeCompare(String(b.nextBillDate)));
});

export const finSavePlan = callable<{ id?: string | null; data?: Doc }>(async (req) => {
  const by = await requireSuper(req);
  const data = parsePlan(req.data.data ?? {});
  if (!GST_RATES.includes(data.gstRate as (typeof GST_RATES)[number])) bad("gstRate");
  const client = await loadClient(data.clientId);
  const row = { ...data, projectId: data.projectId || client.projectId, clientName: client.name };
  if (req.data.id) {
    const ref = C.plans.doc(idOf(req.data.id));
    if (!(await ref.get()).exists) fail("not-found", "finNotFound");
    await ref.update({ ...row, updatedAt: now(), updatedBy: by.uid });
    await log(by, "finPlanEdit", ref.id, { name: row.name });
    return { id: ref.id };
  }
  const ref = await C.plans.add({ ...row, lastInvoiceId: null, createdAt: now(), createdBy: by.uid, updatedAt: now() });
  await log(by, "finPlanAdd", ref.id, { name: row.name });
  return { id: ref.id };
});

/** Plan cha pudhcha bill: draft invoice (tumhi tapasun issue / send karta), pudhchi tarikh ek cycle pudhe. */
export const finGenerateInvoice = callable<{ planId?: string }>(async (req) => {
  const by = await requireSuper(req);
  const ref = C.plans.doc(idOf(req.data.planId, "planId"));
  const snap = await ref.get();
  if (!snap.exists) fail("not-found", "finNotFound");
  const p = snap.data() as ReturnType<typeof parsePlan> & { lastInvoiceId?: string | null };
  if (p.status !== "active") fail("failed-precondition", "finPlanInactive");
  const period = `${p.nextBillDate} to ${addDays(addCycle(p.nextBillDate, p.cycle), -1)}`;
  const date = p.nextBillDate > todayIst() ? todayIst() : p.nextBillDate;
  const body = await invoiceBody({
    clientId: p.clientId,
    projectId: p.projectId,
    date,
    dueDate: addDays(date, p.dueDays),
    lines: [{ description: `${p.name}${p.description ? ` – ${p.description}` : ""} (${period})`, sac: p.sac, qty: 1, rate: p.amount, gstRate: p.gstRate }],
  });
  const inv = C.invoices.doc();
  const batch = db.batch();
  batch.set(inv, { ...body, kind: "invoice", number: null, status: "draft", paid: 0, planId: ref.id, period, createdAt: now(), createdBy: by.uid, updatedAt: now() });
  batch.update(ref, { nextBillDate: addCycle(p.nextBillDate, p.cycle), lastInvoiceId: inv.id, updatedAt: now() });
  await batch.commit();
  await log(by, "finPlanInvoice", ref.id, { invoiceId: inv.id });
  return { invoiceId: inv.id };
});

// ── Services (DEV-000269) ────────────────────────────────────────────

/** Writes the starter list once: the marker stays after, so deleted or edited services never come back. */
async function seedServices(by: By) {
  const marker = C.counters.doc("services-seed");
  const done = await db.runTransaction(async (tx) => {
    if ((await tx.get(marker)).exists) return false;
    tx.create(marker, { at: now(), by: by.uid, count: SERVICE_SEED.length });
    SERVICE_SEED.forEach((s, i) =>
      tx.set(C.services.doc(s.id), { name: s.name, group: s.group, description: "", sac: s.sac, rate: 0, unit: s.unit, active: true, order: i, createdAt: now(), createdBy: by.uid, updatedAt: now() }),
    );
    return true;
  });
  if (done) await log(by, "finServicesSeed", marker.id, { count: SERVICE_SEED.length });
}

export const finServices = callable(async (req) => {
  const by = await requireSuper(req);
  await seedServices(by);
  return (await all(C.services)).sort(
    (a, b) => String(a.group).localeCompare(String(b.group)) || Number(a.order ?? 999) - Number(b.order ?? 999) || String(a.name).localeCompare(String(b.name)),
  );
});

export const finSaveService = callable<{ id?: string | null; data?: Doc }>(async (req) => {
  const by = await requireSuper(req);
  const d = req.data.data ?? {};
  const sac = text(d.sac, "sac", 8);
  if (!isSac(sac)) bad("sac");
  const row = {
    name: text(d.name, "name", 120, true),
    group: text(d.group, "group", 40) || "Other",
    description: text(d.description, "description", 400),
    sac,
    rate: amount(d.rate ?? 0, "rate"),
    unit: oneOf(d.unit ?? "one-time", SERVICE_UNITS, "unit"),
    active: d.active !== false,
  };
  if (req.data.id) {
    const ref = C.services.doc(idOf(req.data.id));
    if (!(await ref.get()).exists) fail("not-found", "finNotFound");
    await ref.update({ ...row, updatedAt: now(), updatedBy: by.uid });
    await log(by, "finServiceEdit", ref.id, { name: row.name });
    return { id: ref.id };
  }
  const ref = await C.services.add({ ...row, order: 999, createdAt: now(), createdBy: by.uid, updatedAt: now() });
  await log(by, "finServiceAdd", ref.id, { name: row.name });
  return { id: ref.id };
});

// ── Tech Associates share (DEV-000270) ───────────────────────────────

/** Founder Hub → Tech Associates: each associate's share of monthly profit, with the receipts it came from. */
export const finTechShares = callable(async (req) => {
  await requireSuper(req);
  const [receipts, invoices, entries, people] = await Promise.all([
    all(C.receipts),
    all(C.invoices),
    all(C.entries),
    db.collection("corp_techAssociates").where("archived", "==", false).limit(LOAD).get(),
  ]);
  const inv = new Map(invoices.map((i) => [i.id, i]));
  const rows = receipts
    .filter((r) => r.status !== "cancelled")
    .map((r) => {
      const i = r.invoiceId ? inv.get(String(r.invoiceId)) : undefined;
      const revenue = !!i && isRevenue({ kind: i.kind as DocKind | undefined }) && i.status !== "cancelled";
      return {
        id: r.id,
        number: String(r.number ?? ""),
        date: String(r.date ?? ""),
        amount: Number(r.amount ?? 0),
        invoiceNumber: i ? String(i.number ?? "") : undefined,
        subtotal: revenue ? Number(i!.subtotal ?? 0) : undefined,
        total: revenue ? Number(i!.total ?? 0) : undefined,
      };
    });
  const expenses = entries.filter((e) => e.type === "expense").map((e) => ({ date: String(e.date ?? ""), amount: Number(e.amount ?? 0) }));
  const associates = people.docs.map((d) => ({
    id: d.id,
    name: String(d.get("name") ?? ""),
    sharePercent: Number(d.get("sharePercent") ?? 0),
    startDate: String(d.get("startDate") ?? ""),
    endDate: (d.get("endDate") as string | null) ?? null,
  }));
  const thisMonth = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 7);
  return computeShares(rows, expenses, associates.filter((a) => a.startDate), thisMonth);
});

// ── Accounts ─────────────────────────────────────────────────────────

export const finAccounts = callable(async (req) => {
  await requireSuper(req);
  const [accounts, entries] = await Promise.all([all(C.accounts), all(C.entries)]);
  const bal: Record<string, number> = {};
  for (const e of entries) bal[e.accountId as string] = round2((bal[e.accountId as string] ?? 0) + (e.type === "income" ? 1 : -1) * Number(e.amount));
  return accounts
    .map((a): Row => ({ ...a, balance: round2(Number(a.opening ?? 0) + (bal[a.id] ?? 0)) }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
});

export const finSaveAccount = callable<{ id?: string | null; data?: Doc }>(async (req) => {
  const by = await requireSuper(req);
  const d = req.data.data ?? {};
  const row = {
    name: text(d.name, "name", 80, true),
    type: oneOf(d.type, ["bank", "cash", "upi", "other"] as const, "type"),
    number: text(d.number, "number", 40),
    opening: amount(d.opening ?? 0, "opening", { min: -1e10 }),
    openingDate: ymd(d.openingDate, "openingDate", false),
    active: d.active !== false,
  };
  if (req.data.id) {
    const ref = C.accounts.doc(idOf(req.data.id));
    if (!(await ref.get()).exists) fail("not-found", "finNotFound");
    await ref.update({ ...row, updatedAt: now() });
    await log(by, "finAccountEdit", ref.id, { name: row.name });
    return { id: ref.id };
  }
  const ref = await C.accounts.add({ ...row, createdAt: now(), createdBy: by.uid });
  await log(by, "finAccountAdd", ref.id, { name: row.name });
  return { id: ref.id };
});

export const finEntries = callable(async (req) => {
  await requireSuper(req);
  return (await all(C.entries)).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt).localeCompare(String(a.createdAt)));
});

export const finSaveEntry = callable<{ id?: string | null; data?: Doc }>(async (req) => {
  const by = await requireSuper(req);
  const d = req.data.data ?? {};
  const accountId = idOf(d.accountId, "accountId");
  if (!(await C.accounts.doc(accountId).get()).exists) bad("accountId");
  const row = {
    type: oneOf(d.type, ["income", "expense"] as const, "type"),
    date: ymd(d.date, "date")!,
    amount: amount(d.amount, "amount", { allowZero: false }),
    accountId,
    projectId: text(d.projectId, "projectId", 64),
    category: text(d.category, "category", 60, true),
    description: text(d.description, "description", 300),
    reference: text(d.reference, "reference", 80),
  };
  if (req.data.id) {
    const ref = C.entries.doc(idOf(req.data.id));
    const cur = await ref.get();
    if (!cur.exists) fail("not-found", "finNotFound");
    if (cur.get("source") === "receipt") fail("failed-precondition", "finFromReceipt");
    await ref.update({ ...row, updatedAt: now(), updatedBy: by.uid });
    await log(by, "finEntryEdit", ref.id, { amount: row.amount });
    return { id: ref.id };
  }
  const ref = await C.entries.add({ ...row, source: "manual", createdAt: now(), createdBy: by.uid });
  await log(by, "finEntryAdd", ref.id, { type: row.type, amount: row.amount });
  return { id: ref.id };
});

export const finDeleteEntry = callable<{ id?: string }>(async (req) => {
  const by = await requireSuper(req);
  const ref = C.entries.doc(idOf(req.data.id));
  const cur = await ref.get();
  if (!cur.exists) return { ok: true };
  if (cur.get("source") === "receipt") fail("failed-precondition", "finFromReceipt");
  await ref.delete();
  await log(by, "finEntryDelete", ref.id, { amount: cur.get("amount"), type: cur.get("type") });
  return { ok: true };
});

/**
 * Billing ani Accounts cha saransh ek call madhe: project-nihay billing status, receivables,
 * P&L (income − expense), mahinyacha hishob (from–to, default chalu FY).
 */
export const finSummary = callable<{ from?: string; to?: string }>(async (req) => {
  await requireSuper(req);
  const today = todayIst();
  const fyStart = `${fyOf(today).slice(0, 4)}-04-01`;
  const from = ymd(req.data.from, "from", false) ?? fyStart;
  const to = ymd(req.data.to, "to", false) ?? today;
  const [invoices, entries, plans] = await Promise.all([all(C.invoices), all(C.entries), all(C.plans)]);

  const projects: Record<string, { invoiced: number; received: number; outstanding: number; overdue: number; income: number; expense: number; plans: number; due: number }> = {};
  const P = (id: unknown) => (projects[String(id || "")] ??= { invoiced: 0, received: 0, outstanding: 0, overdue: 0, income: 0, expense: 0, plans: 0, due: 0 });

  for (const raw of invoices) {
    const i = decorateInvoice(raw, today);
    if (!isRevenue({ kind: i.kind }) || i.status === "draft" || i.status === "cancelled") continue;
    const p = P(i.projectId);
    if (String(i.date) >= from && String(i.date) <= to) p.invoiced = round2(p.invoiced + Number(i.total));
    p.outstanding = round2(p.outstanding + i.balance);
    if (i.overdue) p.overdue = round2(p.overdue + i.balance);
  }
  const months: Record<string, { income: number; expense: number }> = {};
  const categories: Record<string, { type: string; amount: number }> = {};
  for (const e of entries) {
    const d = String(e.date);
    if (d < from || d > to) continue;
    const amt = Number(e.amount);
    const p = P(e.projectId);
    const m = (months[d.slice(0, 7)] ??= { income: 0, expense: 0 });
    const key = `${e.type}:${e.category}`;
    const c = (categories[key] ??= { type: String(e.type), amount: 0 });
    c.amount = round2(c.amount + amt);
    if (e.type === "income") {
      p.income = round2(p.income + amt);
      m.income = round2(m.income + amt);
      if (e.source === "receipt") p.received = round2(p.received + amt);
    } else {
      p.expense = round2(p.expense + amt);
      m.expense = round2(m.expense + amt);
    }
  }
  for (const pl of plans) {
    if (pl.status !== "active") continue;
    const p = P(pl.projectId);
    p.plans += 1;
    if (String(pl.nextBillDate) <= today) p.due += 1;
  }
  return {
    from,
    to,
    today,
    projects,
    months: Object.entries(months)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, v]) => ({ month, ...v, net: round2(v.income - v.expense) })),
    categories: Object.entries(categories).map(([k, v]) => ({ category: k.slice(k.indexOf(":") + 1), ...v })),
  };
});
