/** DEV-000267: Quotation → Proforma → one invoice per payment — the pure rules. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { canTakePayment, docTitle, isRevenue, kindOf, partInvoice, SERIES, statusAfterPay, unbill, type DocLine } from "./finDocs.js";

const line = (description: string, taxable: number, gstRate = 0): DocLine => ({ description, sac: "998314", qty: 1, rate: taxable, gstRate, taxable, tax: Math.round(taxable * gstRate) / 100 });

test("old invoices without a kind stay normal invoices; each kind has its own series", () => {
  assert.equal(kindOf(undefined), "invoice");
  assert.equal(kindOf("junk"), "invoice");
  assert.equal(kindOf("proforma"), "proforma");
  assert.equal(kindOf("quotation"), "quotation");
  assert.deepEqual(SERIES, { invoice: "INV", proforma: "PI", quotation: "QUO" });
  assert.equal(isRevenue({}), true);
  assert.equal(isRevenue({ kind: "proforma" }), false);
  assert.equal(isRevenue({ kind: "quotation" }), false);
});

test("payments only on an issued, unpaid invoice or proforma, never on a quotation", () => {
  assert.equal(canTakePayment({ status: "issued" }), true);
  assert.equal(canTakePayment({ kind: "proforma", status: "partial" }), true);
  assert.equal(canTakePayment({ kind: "proforma", status: "draft" }), false);
  assert.equal(canTakePayment({ kind: "proforma", status: "paid" }), false);
  assert.equal(canTakePayment({ kind: "quotation", status: "issued" }), false);
});

test("₹1,00,000 proforma: ₹40,000 then ₹60,000 make two invoices that add up exactly (GST 0%)", () => {
  const pf = { number: "PI/2026-27/0001", lines: [line("Website", 100000)], interState: false, total: 100000, paid: 0 };
  const a = partInvoice(pf, [], 40000);
  assert.equal(a.total, 40000);
  assert.equal(a.subtotal, 40000);
  assert.equal(a.tax, 0);
  assert.equal(a.roundOff, 0);
  assert.match(a.lines[0].description, /part payment against PI\/2026-27\/0001/);
  assert.deepEqual(a.billed, [40000]);

  const b = partInvoice({ ...pf, paid: 40000 }, a.billed, 60000);
  assert.equal(b.total, 60000);
  assert.equal(b.subtotal, 60000);
  assert.deepEqual(b.billed, [100000]);
  assert.throws(() => partInvoice({ ...pf, paid: 40000 }, a.billed, 60001), /overpay/);
  assert.throws(() => partInvoice(pf, [], 0), /overpay/);
});

test("whole proforma paid at once: the invoice has the proforma's own lines", () => {
  const pf = { number: "PI/2026-27/0002", lines: [line("Design", 30000), line("Hosting", 20000)], interState: false, total: 50000, paid: 0 };
  const inv = partInvoice(pf, [], 50000);
  assert.deepEqual(inv.lines.map((l) => l.description), ["Design", "Hosting"]);
  assert.equal(inv.total, 50000);
});

test("with GST: each part keeps GST in proportion, the last one takes what is left, total is always the amount", () => {
  // 2 lines at 18%: taxable 10,000 + 5,000 = 15,000, tax 2,700, total 17,700.
  const pf = { number: "PI/2026-27/0003", lines: [line("App", 10000, 18), line("Support", 5000, 18)], interState: false, total: 17700, paid: 0 };
  const a = partInvoice(pf, [], 7000.5);
  assert.equal(a.total, 7000.5);
  assert.ok(Math.abs(a.roundOff) < 0.05, `round off ${a.roundOff}`);
  assert.equal(a.cgst + a.sgst, a.tax);
  const b = partInvoice({ ...pf, paid: 7000.5 }, a.billed, 10699.5);
  assert.equal(b.total, 10699.5);
  assert.deepEqual(b.billed, [10000, 5000]);
  assert.equal(Math.round((a.subtotal + b.subtotal) * 100) / 100, 15000);
  assert.equal(Math.round((a.tax + b.tax) * 100) / 100, 2700);
  const other = partInvoice({ ...pf, interState: true }, [], 1000);
  assert.equal(other.igst, other.tax);
  assert.equal(other.cgst, 0);
});

test("cancelling a receipt takes its share back off the proforma", () => {
  assert.deepEqual(unbill([40000, 500], [40000, 200]), [0, 300]);
  assert.deepEqual(unbill([100], [150]), [0]);
  assert.equal(statusAfterPay(0, 100), "issued");
  assert.equal(statusAfterPay(40, 100), "partial");
  assert.equal(statusAfterPay(100, 100), "paid");
});

test("titles: no GSTIN means Invoice, not Tax Invoice", () => {
  assert.equal(docTitle("invoice", true), "Tax Invoice");
  assert.equal(docTitle("invoice", false), "Invoice");
  assert.equal(docTitle("proforma", false), "Proforma Invoice");
  assert.equal(docTitle("quotation", true), "Quotation");
});
