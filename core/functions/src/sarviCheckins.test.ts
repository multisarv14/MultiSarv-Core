import assert from "node:assert/strict";
import { test } from "node:test";

import { checkinText, decide, istParts } from "./sarviCheckins.js";

const ist = (h: number, m = 0) => new Date(Date.UTC(2027, 0, 2, h, m) - 5.5 * 3_600_000);
const none = { waiting: [], failed: [] };

test("DEV-000265: IST day and hour", () => {
  assert.deepEqual(istParts(ist(9, 5)), { day: "2027-01-02", hour: 9 });
  assert.deepEqual(istParts(ist(23, 30)), { day: "2027-01-02", hour: 23 });
});

test("DEV-000265: the morning brief goes once a day between 9 and 12 IST, not when the owner set their own", () => {
  assert.equal(decide({}, none, ist(9, 5), false).brief, true);
  assert.equal(decide({ lastBriefDay: "2027-01-02" }, none, ist(10), false).brief, false);
  assert.equal(decide({}, none, ist(8, 55), false).brief, false);
  assert.equal(decide({}, none, ist(13), false).brief, false);
  assert.equal(decide({}, none, ist(9, 5), true).brief, false);
});

test("DEV-000265: a check-in tells only what is new, in the day, at most every 30 minutes", () => {
  const seen = { waiting: [{ id: "DEV-1", title: "a" }, { id: "DEV-2", title: "b" }], failed: [] };
  const d = decide({ seenWaiting: ["DEV-1"], lastCheckinAt: 0 }, seen, ist(15), false);
  assert.deepEqual(d.fresh.waiting.map((t) => t.id), ["DEV-2"]);
  assert.equal(d.quiet, false);
  assert.equal(decide({ seenWaiting: [] }, seen, ist(22, 30), false).quiet, true);
  assert.equal(decide({ seenWaiting: [], lastCheckinAt: ist(14, 50).getTime() }, seen, ist(15), false).quiet, true);
});

test("DEV-000265: check-in text names each new item", () => {
  const t = checkinText({ waiting: [{ id: "DEV-9", title: "Fix login" }], failed: [{ id: "x", title: "DEV-8 · Build APK" }] });
  assert.match(t, /Waiting for you \(1\):\n- DEV-9: Fix login/);
  assert.match(t, /Stopped with an error \(1\):\n- DEV-8 · Build APK/);
});
