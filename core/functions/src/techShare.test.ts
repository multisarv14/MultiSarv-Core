import assert from "node:assert/strict";
import { test } from "node:test";

import { basicOf, computeShares, monthsBetween } from "./techShare.js";

test("DEV-000270: months between", () => {
  assert.deepEqual(monthsBetween("2026-11", "2027-02"), ["2026-11", "2026-12", "2027-01", "2027-02"]);
});

test("DEV-000270: basic amount is before GST; advances count 0", () => {
  assert.equal(basicOf({ id: "a", number: "R1", date: "2027-01-05", amount: 1180, subtotal: 1000, total: 1180 }), 1000);
  assert.equal(basicOf({ id: "b", number: "R2", date: "2027-01-05", amount: 500 }), 0);
});

test("DEV-000270: 15% of monthly profit, never negative, only while active", () => {
  const receipts = [
    { id: "1", number: "RCT/1", date: "2027-01-10", amount: 118000, subtotal: 100000, total: 118000, invoiceNumber: "INV/1" },
    { id: "2", number: "RCT/2", date: "2027-02-03", amount: 10000, subtotal: 10000, total: 10000, invoiceNumber: "INV/2" },
    { id: "3", number: "RCT/3", date: "2027-02-04", amount: 5000 },
  ];
  const expenses = [
    { date: "2027-01-20", amount: 20000 },
    { date: "2027-02-10", amount: 30000 },
  ];
  const r = computeShares(receipts, expenses, [{ id: "s", name: "Sumit", sharePercent: 15, startDate: "2027-01-01" }], "2027-02");
  const jan = r.months.find((m) => m.month === "2027-01")!;
  assert.equal(jan.revenue, 100000);
  assert.equal(jan.profit, 80000);
  const feb = r.months.find((m) => m.month === "2027-02")!;
  assert.equal(feb.profit, -20000);
  assert.equal(feb.receipts.length, 1, "advance is not revenue");
  const s = r.associates[0];
  assert.deepEqual(
    s.months.map((m) => m.share),
    [12000, 0],
  );
  assert.equal(s.total, 12000);
  const later = computeShares(receipts, expenses, [{ id: "x", name: "Late", sharePercent: 10, startDate: "2027-02-01" }], "2027-02");
  assert.equal(later.associates[0].months.length, 1);
  assert.equal(later.associates[0].total, 0);
});
