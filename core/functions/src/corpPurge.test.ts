import assert from "node:assert/strict";
import { test } from "node:test";

import { isTestHistory, isTestRecord } from "./corpPurge.js";

test("DEV-000268: only archived test-name records are test records", () => {
  assert.ok(isTestRecord("directors", { name: "pooja", archived: true }));
  assert.ok(!isTestRecord("directors", { name: "pooja", archived: false }));
  assert.ok(!isTestRecord("directors", { name: "Ramdas Vitthal Raut", archived: true }));
  assert.ok(!isTestRecord("investors", { name: "sumit", archived: true }));
});

test("DEV-000268: history lines with a test name go, real changes stay", () => {
  const none = new Set<string>();
  assert.ok(isTestHistory({ kind: "directors", recordTitle: "smita", changes: [] }, none, "r1"));
  assert.ok(isTestHistory({ kind: "directors", recordTitle: "Ramdas Vitthal Raut", changes: [{ field: "name", from: "smita", to: "Ramdas Vitthal Raut" }] }, none, "r1"));
  assert.ok(isTestHistory({ kind: "shareholders", recordTitle: "Mukesh", changes: [{ field: "name", from: "ram", to: "Mukesh" }] }, none, "r2"));
  assert.ok(!isTestHistory({ kind: "directors", recordTitle: "Mukesh Vilasarav Bhandarge", changes: [{ field: "name", from: "Mukesh Bhandarge", to: "Mukesh Vilasarav Bhandarge" }] }, none, "r3"));
  assert.ok(!isTestHistory({ kind: "shareholders", recordTitle: "Mukesh", changes: [{ field: "holderType", from: "company", to: "individual" }] }, none, "r2"));
  assert.ok(!isTestHistory({ kind: "company", recordTitle: "ram", changes: [] }, none, "c"));
  assert.ok(isTestHistory({ kind: "directors", recordTitle: "anything", changes: [] }, new Set(["x"]), "x"));
});
