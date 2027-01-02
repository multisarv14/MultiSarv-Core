/**
 * DEV-000267: Quotation → Proforma → invoice per payment, with the real finance callables against the Firestore
 * EMULATOR. Run: `npm run test:finance`.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith("demo-")) throw new Error("Emulator only (demo- project).");

const { db } = await import("./shared.js");
const fin = await import("./finance.js");

const OWNER = "owner-uid";
type Fn = { run: (req: unknown) => Promise<unknown> };
const call = <T = Record<string, unknown>>(fn: unknown, data: object) =>
  (fn as Fn).run({ auth: { uid: OWNER, token: { superAdmin: true } }, data }) as Promise<T>;
const doc = async (id: string) => (await db.collection("fin_invoices").doc(id).get()).data()!;

test("quotation → proforma → invoice for each payment", { timeout: 120_000 }, async (t) => {
  await db.collection("admins").doc(OWNER).set({ name: "Owner", email: "owner@example.com", role: "superAdmin", active: true, projects: {} });
  await db.collection("settings").doc("company").set({ name: "MultiSarv Technologies Pvt. Ltd.", gstin: "", state: "Maharashtra" });
  const { id: clientId } = await call<{ id: string }>(fin.finSaveClient, { data: { name: "Acme", stateCode: "27" } });
  const lines = [{ description: "Website build", sac: "998314", qty: 1, rate: 100000, gstRate: 0 }];

  let quoteId = "";
  let pfId = "";
  await t.test("quotation gets a QUO number; Convert makes a proforma draft and marks it accepted", async () => {
    ({ id: quoteId } = await call<{ id: string }>(fin.finSaveInvoice, { data: { kind: "quotation", clientId, date: "2027-01-02", lines } }));
    const issued = await call<{ number: string }>(fin.finInvoiceAction, { id: quoteId, action: "issue" });
    assert.equal(issued.number, "QUO/2026-27/0001");
    const r = await call<{ proformaId: string }>(fin.finInvoiceAction, { id: quoteId, action: "convert" });
    pfId = r.proformaId;
    const q = await doc(quoteId);
    assert.equal(q.status, "accepted");
    assert.equal(q.convertedTo, pfId);
    const pf = await doc(pfId);
    assert.equal(pf.kind, "proforma");
    assert.equal(pf.status, "draft");
    assert.equal(pf.total, 100000);
    assert.equal(pf.quoteNumber, "QUO/2026-27/0001");
    await assert.rejects(call(fin.finInvoiceAction, { id: quoteId, action: "cancel" }), /finQuoteClosed/);
  });

  await t.test("proforma gets a PI number and is not revenue", async () => {
    const r = await call<{ number: string }>(fin.finInvoiceAction, { id: pfId, action: "issue" });
    assert.equal(r.number, "PI/2026-27/0001");
    const s = await call<{ projects: Record<string, { invoiced: number; outstanding: number }> }>(fin.finSummary, { from: "2026-04-01", to: "2027-03-31" });
    assert.equal(Object.values(s.projects).reduce((a, p) => a + p.invoiced + p.outstanding, 0), 0);
  });

  let firstReceipt = "";
  await t.test("₹40,000 received → ₹40,000 invoice, ₹60,000 left on the proforma", async () => {
    const r = await call<{ id: string; number: string; invoiceNumber: string }>(fin.finSaveReceipt, { data: { invoiceId: pfId, amount: 40000, date: "2027-01-03", mode: "upi" } });
    firstReceipt = r.id;
    assert.equal(r.number, "RCT/2026-27/0001");
    assert.equal(r.invoiceNumber, "INV/2026-27/0001");
    const one = await call<{ invoice: { paid: number; balance: number; status: string }; receipts: unknown[]; made: { number: string; total: number; status: string }[] }>(fin.finInvoice, { id: pfId });
    assert.equal(one.invoice.paid, 40000);
    assert.equal(one.invoice.balance, 60000);
    assert.equal(one.invoice.status, "partial");
    assert.equal(one.receipts.length, 1);
    assert.deepEqual(one.made.map((m) => [m.number, m.total, m.status]), [["INV/2026-27/0001", 40000, "paid"]]);
    const s = await call<{ projects: Record<string, { invoiced: number; outstanding: number }> }>(fin.finSummary, { from: "2026-04-01", to: "2027-03-31" });
    assert.equal(Object.values(s.projects).reduce((a, p) => a + p.invoiced, 0), 40000);
    assert.equal(Object.values(s.projects).reduce((a, p) => a + p.outstanding, 0), 0);
  });

  await t.test("more than the balance is refused; a quotation takes no payment", async () => {
    await assert.rejects(call(fin.finSaveReceipt, { data: { invoiceId: pfId, amount: 60001, date: "2027-01-03", mode: "upi" } }), /finOverpay/);
    await assert.rejects(call(fin.finSaveReceipt, { data: { invoiceId: quoteId, amount: 10, date: "2027-01-03", mode: "upi" } }), /finNotOpen/);
  });

  await t.test("the rest ₹60,000 → second invoice, proforma fully paid", async () => {
    const r = await call<{ invoiceNumber: string }>(fin.finSaveReceipt, { data: { invoiceId: pfId, amount: 60000, date: "2027-01-04", mode: "bank" } });
    assert.equal(r.invoiceNumber, "INV/2026-27/0002");
    const pf = await doc(pfId);
    assert.equal(pf.status, "paid");
    assert.deepEqual(pf.billed, [100000]);
  });

  await t.test("cancelling a receipt cancels its invoice and puts the amount back on the proforma", async () => {
    await call(fin.finCancelReceipt, { id: firstReceipt, reason: "wrong entry" });
    const one = await call<{ invoice: { paid: number; status: string; billed: number[] }; made: { number: string; status: string }[] }>(fin.finInvoice, { id: pfId });
    assert.equal(one.invoice.paid, 60000);
    assert.equal(one.invoice.status, "partial");
    assert.deepEqual(one.invoice.billed, [60000]);
    assert.deepEqual(one.made.map((m) => [m.number, m.status]), [["INV/2026-27/0001", "cancelled"], ["INV/2026-27/0002", "paid"]]);
  });

  await t.test("DEV-000268: issuer = marketing name until the legal part is filled, then legal name, CIN, registered office", async () => {
    await db.collection("settings").doc("company").set({ name: "MultiSarv", gstin: "", address: "Kasba Peth", city: "Pune" });
    let s = await call<{ name: string; legalName: string; cin: string; registeredAddress: string }>(fin.finSeller, {});
    assert.equal(s.name, "MultiSarv");
    assert.equal(s.legalName, "MultiSarv");
    await db.collection("corp_company").doc("profile").set({ name: "MultiSarv Technologies Private Limited", cin: "U62099PN2026PTC264131", registeredAddress: "Dehu, Pune 412109" });
    s = await call<{ name: string; legalName: string; cin: string; registeredAddress: string }>(fin.finSeller, {});
    assert.equal(s.name, "MultiSarv");
    assert.equal(s.legalName, "MultiSarv Technologies Private Limited");
    assert.equal(s.cin, "U62099PN2026PTC264131");
    assert.equal(s.registeredAddress, "Dehu, Pune 412109");
  });

  await t.test("an old-style invoice (no kind) still works as before", async () => {
    const { id } = await call<{ id: string }>(fin.finSaveInvoice, { data: { clientId, date: "2027-01-05", lines: [{ description: "AMC", qty: 1, rate: 5000, gstRate: 0 }] } });
    await db.collection("fin_invoices").doc(id).update({ kind: null });
    const r = await call<{ number: string }>(fin.finInvoiceAction, { id, action: "issue" });
    assert.equal(r.number, "INV/2026-27/0003");
    const rc = await call<{ invoiceNumber: string | null }>(fin.finSaveReceipt, { data: { invoiceId: id, amount: 2000, date: "2027-01-05", mode: "cash" } });
    assert.equal(rc.invoiceNumber, null);
    assert.equal((await doc(id)).status, "partial");
  });
});

test("DEV-000269: services list is seeded once, editable, and never re-added", { timeout: 60_000 }, async () => {
  await db.collection("admins").doc(OWNER).set({ name: "Owner", email: "owner@example.com", role: "superAdmin", active: true, projects: {} }, { merge: true });
  const first = await call<Array<{ id: string; name: string; rate: number; active: boolean }>>(fin.finServices, {});
  assert.ok(first.length >= 15);
  assert.ok(first.every((s) => s.rate === 0 && s.active));
  const play = first.find((s) => s.id === "svc-play-publish")!;
  await call(fin.finSaveService, { id: play.id, data: { ...play, rate: 5000, active: false } });
  await db.collection("fin_services").doc("svc-consulting").delete();
  const again = await call<Array<{ id: string; rate: number; active: boolean }>>(fin.finServices, {});
  assert.equal(again.length, first.length - 1, "a deleted service is not seeded back");
  const p2 = again.find((s) => s.id === "svc-play-publish")!;
  assert.equal(p2.rate, 5000);
  assert.equal(p2.active, false);
  const { id } = await call<{ id: string }>(fin.finSaveService, { data: { name: "Logo design", group: "Design", sac: "998391", rate: 2500, unit: "item" } });
  assert.ok(id);
  await assert.rejects(call(fin.finSaveService, { data: { name: "Bad", sac: "12ab" } }));
  await assert.rejects(call(fin.finSaveService, { data: { name: "Bad", unit: "week" } }));
});


test("DEV-000270: tech associate share = % of monthly profit (basic received minus expenses)", { timeout: 60_000 }, async () => {
  await db.collection("corp_techAssociates").doc("ta1").set({ name: "Test Associate", sharePercent: 15, startDate: "2026-01-01", status: "active", archived: false });
  await db.collection("corp_techAssociates").doc("ta2").set({ name: "Archived", sharePercent: 50, startDate: "2026-01-01", status: "ended", archived: true });
  const r = await call<{ months: Array<{ month: string; revenue: number; expenses: number; profit: number }>; associates: Array<{ name: string; total: number; months: Array<{ month: string; share: number }> }> }>(fin.finTechShares, {});
  assert.equal(r.associates.length, 1, "archived associates are left out");
  assert.equal(r.associates[0].name, "Test Associate");
  for (const m of r.associates[0].months) {
    const month = r.months.find((x) => x.month === m.month)!;
    assert.equal(m.share, month.profit > 0 ? Math.round(month.profit * 15) / 100 : 0);
  }
  assert.ok(r.months.some((m) => m.revenue > 0), "earlier receipts against invoices count as revenue");
});
