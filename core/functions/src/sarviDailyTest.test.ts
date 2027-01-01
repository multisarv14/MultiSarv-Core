import assert from "node:assert/strict";
import { test } from "node:test";

import { dailySummary, DAILY_NOTE, DAILY_QUESTIONS } from "./sarviDailyTest.js";

test("DEV-000265: daily test: 10 questions that only ask, and a summary line per question", () => {
  assert.equal(DAILY_QUESTIONS.length, 10);
  assert.match(DAILY_NOTE, /do not write any action line/);
  const s = dailySummary("2027-01-02", [
    { q: "Browser?", a: "हो, माझ्याकडे खरा Chrome browser आहे.", ms: 12_000 },
    { q: "Minutes?", a: null, ms: null },
  ]);
  assert.match(s, /^🧪 Sarvi daily test, 2027-01-02: 1 of 2 answered\./);
  assert.match(s, /1\. Browser\?\n {3}→ हो, माझ्याकडे खरा Chrome browser आहे\. \(12 s\)/);
  assert.match(s, /2\. Minutes\?\n {3}→ no answer \(it failed\)/);
});
