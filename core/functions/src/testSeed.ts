/**
 * Test mode: dummy data. Live madhun fakt panel chalnyasathi lagnara paya (admins, roles,
 * projects, settings) VACHTO; tickets, chat, finance, corporate he sagla banavat (dummy) —
 * aaplyach callables madhun, mhanje data cha akar live sarkhach.
 *
 * Fakt `testEnv.ts` madhun (CORE_ENV=test → `db` = test database).
 */
import { getFirestore, type Firestore } from "firebase-admin/firestore";

import { KINDS, type Field, type KindDef } from "./corporateSchema.js";
import { db, FieldValue } from "./shared.js";
import { CEO_UID } from "./tickets.js";

/** `fn` callable `uid` mhanun chalva (test database var). */
export type RunAs = (fn: string, uid: string, data: Record<string, unknown>) => Promise<unknown>;

/** Live madhun ghetlela paya — login, roles, projects list, company settings. */
const BASE = ["admins", "roles", "projects", "settings"];

const test = db as Firestore;

const IST = 5.5 * 3600_000;
/** YYYY-MM-DD (IST), aaj + `d` divas. */
const day = (d: number) => new Date(Date.now() + IST + d * 86400_000).toISOString().slice(0, 10);
const pick = <T>(xs: T[], i: number) => xs[((i % xs.length) + xs.length) % xs.length];

const PEOPLE = ["Aarav Mehta", "Priya Kulkarni", "Rohan Deshpande", "Sneha Iyer", "Vikram Joshi", "Ananya Rao", "Kabir Shah", "Meera Nair"];
const FIRMS = ["Sahyadri Ventures LLP", "Konkan Capital Partners", "Deccan Angels Fund", "Western Ghats Holdings"];

const TICKETS: { kind: "dev" | "client"; title: string; description: string; priority: string }[] = [
  { kind: "dev", title: "Login page shows blank screen on Safari", description: "On Safari 17 the login page stays white after the logo animation. Chrome and Firefox work.", priority: "high" },
  { kind: "dev", title: "Add export to Excel on invoices list", description: "Finance team wants to export the filtered invoices list (number, client, total, status) to .xlsx.", priority: "medium" },
  { kind: "dev", title: "Push notification arrives twice on Android", description: "When the app is in the background, a chat message shows two notifications.", priority: "critical" },
  { kind: "dev", title: "Dashboard counts load slowly", description: "Dashboard stat cards take 4–5 seconds to show numbers on a slow connection.", priority: "medium" },
  { kind: "dev", title: "Dark mode: low contrast on ticket badges", description: "Status badges are hard to read in dark mode, especially UAT and Hold.", priority: "low" },
  { kind: "dev", title: "Payment gateway webhook timeout", description: "Webhook takes more than 10s and the gateway retries. Orders get marked paid twice.", priority: "showstopper" },
  { kind: "dev", title: "Profile photo upload fails above 5 MB", description: "Uploading a 6 MB photo shows a generic error. Compress on the client or show the size limit.", priority: "medium" },
  { kind: "dev", title: "Search in chat does not match Marathi text", description: "Searching for a Marathi word returns no results even though the message exists.", priority: "low" },
  { kind: "client", title: "Client cannot download last month's invoice", description: "Client says the invoice PDF link opens a blank page.", priority: "high" },
  { kind: "client", title: "Request: add second billing address", description: "Client wants invoices for their Pune branch to show the Pune address.", priority: "medium" },
  { kind: "client", title: "Wrong GST rate on AMC invoice", description: "AMC invoice was raised at 12% GST instead of 18%.", priority: "high" },
  { kind: "client", title: "Need training session for new staff", description: "Client has 4 new staff members and wants a 1-hour walkthrough of the panel.", priority: "low" },
];

const COMMENTS = [
  "Checked this — I can reproduce it.",
  "Working on a fix, should be ready by tomorrow.",
  "Fix is on /test, please verify.",
  "Verified on /test, looks good.",
  "Need more details: which device and app version?",
  "Shared screenshots on the chat.",
];

const CHAT_LINES = [
  "Hi, do you have a minute?",
  "Sure, tell me.",
  "Can you check the latest build on /test?",
  "Checking now 👍",
  "Looks good. One small issue on the invoices page.",
  "Noted, I'll raise a ticket.",
  "Thanks!",
  "Meeting at 4 pm today?",
  "Yes, works for me.",
];

/** Sagla test data kadhto (paya pan) — `_test` (meta) sodun. */
async function wipeAll() {
  if (test.databaseId !== "test") throw new Error("refusing to wipe a non-test database");
  for (const c of await test.listCollections()) if (c.id !== "_test") await test.recursiveDelete(c);
}

/** Live → test: fakt BASE collections che top-level docs (subcollections nahi). Live fakt vachto. */
async function copyBase() {
  const live = getFirestore();
  const writer = test.bulkWriter();
  let n = 0;
  for (const id of BASE) {
    for (const d of (await live.collection(id).get()).docs) {
      const data = { ...d.data() };
      // Push tokens: test madhun kharya phones la kahich jau naye.
      if (id === "admins") {
        delete data.pushDevices;
        delete data.pushTokens;
      }
      writer.set(test.doc(d.ref.path), data);
      n++;
    }
  }
  await writer.close();
  return n;
}

// ── Corporate: schema varun kimmat ──────────────────────────────────

/** Patterns (PAN, GSTIN …) la julnare dummy kramank. */
function patterned(p: NonNullable<Field["pattern"]>, i: number) {
  const L = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const l = (k: number) => L[(i * 7 + k * 3) % L.length];
  const n4 = String(1234 + i * 1111).slice(-4);
  switch (p) {
    case "pan":
      return `${l(0)}${l(1)}${l(2)}P${l(3)}${n4}${l(4)}`;
    case "tan":
      return `PNE${l(0)}${String(12345 + i).slice(-5)}${l(1)}`;
    case "gstin":
      return `27${l(0)}${l(1)}${l(2)}P${l(3)}${n4}${l(4)}1Z${(i % 9) + 1}`;
    case "cin":
      return `U72900MH2020PTC${String(123456 + i).slice(-6)}`;
    case "din":
      return String(9_000_000 + i * 137).padStart(8, "0");
  }
}

const FUTURE = /expiry|renewal|due|next|valid|maturity|until/i;

function valueFor(def: KindDef, f: Field, i: number, refs: Record<string, string[]>): unknown {
  const k = f.key;
  switch (f.type) {
    case "select": {
      const opts = (f.options ?? []).filter((o) => o.value);
      return opts.length ? pick(opts, i).value : undefined;
    }
    case "bool":
      return i % 2 === 0;
    case "date":
      return FUTURE.test(k) ? day(30 + i * 45) : day(-(60 + i * 90));
    case "money":
      if (k === "faceValue") return 10;
      if (k === "authorizedCapital") return 1_000_000 * (i + 1);
      if (k === "paidUpCapital") return 500_000 * (i + 1);
      return 25_000 * (i + 1) * (i + 2);
    case "number":
      return k === "shares" ? 10_000 * (i + 1) : 100 * (i + 1);
    case "percent":
      return pick([40, 35, 25], i);
    case "email":
      return `${def.kind.toLowerCase()}${i + 1}@example.com`;
    case "phone":
      return `+91 98${String(76543210 + i * 1111).slice(-8)}`;
    case "url":
      return "https://example.com";
    case "ref": {
      const ids = refs[f.ref!] ?? [];
      return ids.length ? pick(ids, i) : undefined;
    }
    case "textarea":
      return `Dummy ${f.label.toLowerCase()} for testing.`.slice(0, f.max ?? 5000);
    default: {
      if (f.pattern) return patterned(f.pattern, i);
      if (k === def.titleField || k === "name") {
        if (def.kind === "company") return "MultiSarv Test Pvt Ltd";
        if (def.kind === "directors" || def.kind === "shareholders") return pick(PEOPLE, i + (def.kind === "shareholders" ? 3 : 0));
        if (def.kind === "investors" || def.kind === "relatedParties") return pick(FIRMS, i);
        return `${def.singular} ${i + 1}`;
      }
      return `Sample ${f.label}`.slice(0, f.max ?? 200);
    }
  }
}

/** Required, list / filter, ani pattern / contact fields bharto — baki optional rikame (uda. resignation date). */
function recordFor(def: KindDef, i: number, refs: Record<string, string[]>) {
  const data: Record<string, unknown> = {};
  for (const f of def.fields) {
    const want = f.required || f.list || f.filter || f.pattern || ["email", "phone", "money", "percent"].includes(f.type);
    if (!want) continue;
    const v = valueFor(def, f, i, refs);
    if (v !== undefined) data[f.key] = v;
  }
  if (def.kind === "shareTxns") {
    // Fakt allotment — cap table balance nehami barobar.
    data.type = "allotment";
    data.fromHolder = null;
    data.toHolder = pick(refs.shareholders ?? [], i);
  }
  if (def.kind === "capital") data.paidUpCapital = Math.min(Number(data.paidUpCapital), Number(data.authorizedCapital));
  return data;
}

// ── Seed ─────────────────────────────────────────────────────────────

export async function seedDummy(uid: string, runAs: RunAs) {
  const started = Date.now();
  const counts: Record<string, number> = {};
  const errors: string[] = [];
  const add = (label: string) => (counts[label] = (counts[label] ?? 0) + 1);
  const attempt = async <T = Record<string, unknown>>(label: string, fn: string, as: string, data: Record<string, unknown>): Promise<T | null> => {
    try {
      const r = (await runAs(fn, as, data)) as T;
      add(label);
      return r;
    } catch (e) {
      if (errors.length < 40) errors.push(`${label} (${fn}): ${(e as Error).message ?? e}`);
      return null;
    }
  };

  await wipeAll();
  counts.base = await copyBase();
  if (!(await test.doc(`admins/${uid}`).get()).exists) throw new Error("Your admin profile was not found in live");

  const others = (await test.collection("admins").get()).docs
    // CEO agent (Claude key lagte) nako — fakt kharya lokansarkhe sahkari.
    .filter((d) => d.id !== uid && d.id !== CEO_UID && d.get("active") === true)
    .map((d) => d.id)
    .slice(0, 5);
  const projects = ["multisarv", ...(await test.collection("projects").get()).docs.map((d) => d.id).filter((id) => id !== "multisarv")];

  // Tickets: raise → kahi assign, status pudhe, comments.
  const FLOW: string[][] = [[], ["inProcess"], ["inProcess", "uat"], ["inProcess", "uat", "readyForApproval", "approved", "live", "closed"], ["inProcess", "hold"], []];
  for (const [i, t] of TICKETS.entries()) {
    const res = await attempt<{ id: string }>("tickets", "raiseTicket", uid, { ...t, projectId: pick(projects, i) });
    if (!res?.id) continue;
    if (others.length) await attempt("ticket assignments", "assignTicket", uid, { id: res.id, assignee: pick(others, i) });
    for (const to of pick(FLOW, i)) await attempt("ticket status changes", "setTicketStatus", uid, { id: res.id, status: to });
    for (let c = 0; c < (i % 3) + 1; c++) await attempt("ticket comments", "addTicketComment", c % 2 && others.length ? pick(others, i) : uid, { id: res.id, text: pick(COMMENTS, i + c) });
  }

  // Chat: pratyek sahkaryasobat sambhashan + ek group.
  for (const [o, other] of others.entries()) {
    const n = 4 + (o % 4);
    for (let m = 0; m < n; m++) {
      const mine = m % 2 === 0;
      await attempt("chat messages", "sendChatMessage", mine ? uid : other, { to: mine ? other : uid, text: pick(CHAT_LINES, m + o) });
    }
  }
  if (others.length >= 2) {
    const g = await attempt<{ chatId: string }>("chat groups", "createChatGroup", uid, { name: "Product team (test)", description: "Dummy group for testing", members: others });
    if (g?.chatId) {
      const lines = ["Welcome to the test group 👋", "Release plan for this week is on the board.", "I'll take the invoices bug.", "Great, thanks!"];
      for (const [m, text] of lines.entries()) await attempt("chat messages", "sendChatMessage", m === 0 ? uid : pick(others, m), { chatId: g.chatId, text });
    }
  }

  // Finance: accounts, clients, invoices (kahi issue), receipts, plans, entries.
  const acc: string[] = [];
  for (const a of [
    { name: "HDFC Current A/c", type: "bank", number: "XXXX4521", opening: 250000, openingDate: day(-120) },
    { name: "Petty cash", type: "cash", opening: 15000, openingDate: day(-120) },
    { name: "Company UPI", type: "upi", number: "multisarv@hdfc", opening: 0, openingDate: day(-120) },
  ]) {
    const r = await attempt<{ id: string }>("finance accounts", "finSaveAccount", uid, { data: a });
    if (r?.id) acc.push(r.id);
  }
  const clients: string[] = [];
  for (const [i, c] of [
    { name: "Shree Ganesh Traders", gstin: "27AABCS1234F1Z5", state: "Maharashtra", address: "Shop 12, Laxmi Road, Pune 411030", email: "accounts@ganeshtraders.example", phone: "+91 9822012345", contact: "Suresh Patil" },
    { name: "TechNova Solutions Pvt Ltd", gstin: "29AAGCT5678K1Z2", state: "Karnataka", address: "4th Floor, Indiranagar, Bengaluru 560038", email: "finance@technova.example", phone: "+91 9845098450", contact: "Ritu Sharma" },
    { name: "Green Leaf Organics", gstin: "24AADCG9012M1Z8", state: "Gujarat", address: "Plot 7, GIDC, Ahmedabad 382445", email: "billing@greenleaf.example", phone: "+91 9898012345", contact: "Hardik Patel" },
    { name: "Sunrise Clinic", stateCode: "27", state: "Maharashtra", address: "Baner, Pune 411045", email: "admin@sunriseclinic.example", phone: "+91 9011122233", contact: "Dr. Neha Gokhale" },
  ].entries()) {
    const r = await attempt<{ id: string }>("finance clients", "finSaveClient", uid, { data: { ...c, projectId: pick(projects, i) } });
    if (r?.id) clients.push(r.id);
  }
  const ITEMS = [
    { description: "Monthly maintenance & support", sac: "998313", qty: 1, rate: 15000, gstRate: 18 },
    { description: "Mobile app development – milestone", sac: "998314", qty: 1, rate: 85000, gstRate: 18 },
    { description: "Cloud hosting (per month)", sac: "998315", qty: 3, rate: 4500, gstRate: 18 },
    { description: "Website redesign", sac: "998314", qty: 1, rate: 42000, gstRate: 18 },
    { description: "Staff training (hours)", sac: "999293", qty: 6, rate: 2000, gstRate: 18 },
  ];
  for (let i = 0; i < 7 && clients.length; i++) {
    const lines = [pick(ITEMS, i), ...(i % 2 ? [pick(ITEMS, i + 2)] : [])];
    const inv = await attempt<{ id: string }>("invoices", "finSaveInvoice", uid, {
      data: { clientId: pick(clients, i), date: day(-75 + i * 10), dueDate: day(-60 + i * 10), lines, notes: "Thank you for your business.", terms: "Payment due within 15 days." },
    });
    if (!inv?.id || i >= 5) continue; // 5, 6 draft rahatat
    await attempt("invoices issued", "finInvoiceAction", uid, { id: inv.id, action: "issue" });
    if (i > 2) continue; // 3, 4 unpaid
    const full = await attempt<{ total?: number }>("invoice reads", "finInvoice", uid, { id: inv.id });
    const total = Number(full?.total ?? 0);
    if (total > 0) {
      await attempt("receipts", "finSaveReceipt", uid, {
        data: { date: day(-50 + i * 10), amount: i === 2 ? Math.round(total / 2) : total, mode: pick(["bank", "upi", "cheque"], i), reference: `UTR${String(880000 + i * 137)}`, invoiceId: inv.id, accountId: pick(acc, i) ?? null },
      });
    }
  }
  if (clients.length) {
    await attempt("billing plans", "finSavePlan", uid, { data: { name: "Support retainer", clientId: clients[0], description: "Monthly support", sac: "998313", amount: 15000, gstRate: 18, cycle: "monthly", startDate: day(-90), nextBillDate: day(5) } });
    await attempt("billing plans", "finSavePlan", uid, { data: { name: "Annual maintenance (AMC)", clientId: pick(clients, 1), sac: "998313", amount: 120000, gstRate: 18, cycle: "yearly", startDate: day(-200), nextBillDate: day(165) } });
  }
  const ENTRIES = [
    { type: "expense", category: "Salaries", amount: 185000, description: "Salaries – staff" },
    { type: "expense", category: "Rent", amount: 45000, description: "Office rent" },
    { type: "expense", category: "Cloud hosting", amount: 12400, description: "Firebase & Google Cloud" },
    { type: "expense", category: "Software", amount: 6800, description: "Design & dev tools" },
    { type: "expense", category: "Travel", amount: 3200, description: "Client visit – Mumbai" },
    { type: "income", category: "Consulting", amount: 25000, description: "One-time consulting" },
    { type: "income", category: "Interest", amount: 1850, description: "Bank interest" },
    { type: "expense", category: "Internet", amount: 2499, description: "Office broadband" },
  ];
  for (const [i, e] of ENTRIES.entries()) {
    if (!acc.length) break;
    await attempt("account entries", "finSaveEntry", uid, { data: { ...e, accountId: pick(acc, i % 2), date: day(-(i * 9 + 3)), reference: `REF-${1000 + i}` } });
  }

  // Corporate: pratyek kind che 3 record (company 1), schema kramane — refs aadhi banalele vapartat.
  const refs: Record<string, string[]> = {};
  for (const def of KINDS) {
    const n = def.singleton ? 1 : 3;
    for (let i = 0; i < n; i++) {
      const r = await attempt<{ id: string }>(`corporate ${def.label.toLowerCase()}`, "corpSave", uid, { kind: def.kind, data: recordFor(def, i, refs) });
      if (r?.id) (refs[def.kind] ??= []).push(r.id);
    }
  }

  const records = Object.entries(counts)
    .filter(([k]) => k !== "base")
    .reduce((s, [, v]) => s + v, 0);
  const res = { records, counts, errors, seconds: Math.round((Date.now() - started) / 1000) };
  await test.doc("_test/meta").set({ status: "ready", lastSeedAt: FieldValue.serverTimestamp(), lastSeed: res, error: errors.length ? `${errors.length} item(s) could not be created` : null }, { merge: true });
  return res;
}
