import assert from "node:assert/strict";
import { test } from "node:test";

import { EXPLAIN_SIMPLY, ownerPrompt, selfPrompt, SPEAK_UP } from "./sarviSelf.js";
import { minutesGroup } from "./sarviEyes.js";

test("DEV-000265: Sarvi is told how it runs, and where the live minutes are only when it can look", () => {
  const master = selfPrompt(true);
  assert.match(master, /real Chrome browser/);
  assert.match(master, /GitHub minutes/);
  assert.match(master, /2,000 free minutes/);
  assert.match(master, /logs\/github-minutes\.json/);
  assert.match(master, /Not yours to do/);
  assert.doesNotMatch(selfPrompt(false), /github-minutes\.json/);
  assert.match(selfPrompt(false), /Master only/);
  assert.match(SPEAK_UP, /without being asked/);
  assert.match(EXPLAIN_SIMPLY, /example/);
});

test("DEV-000265: GitHub runs are counted under plain groups", () => {
  assert.equal(minutesGroup("CEO usage probe"), "Claude usage check");
  assert.equal(minutesGroup("CEO · abc123"), "Sarvi ticket work");
  assert.equal(minutesGroup("Deploy Core · backend,web"), "Deploy");
  assert.equal(minutesGroup("CI web"), "Checks (CI)");
  assert.equal(minutesGroup("CI"), "Checks (CI)");
});

test("DEV-000265: Sarvi knows how the owner works, and reads company facts instead of guessing", () => {
  assert.match(ownerPrompt(true), /Discuss first/);
  assert.match(ownerPrompt(true), /core-data\//);
  assert.doesNotMatch(ownerPrompt(false), /core-data\//);
  assert.match(ownerPrompt(false), /saved rules \(RULES\) always win/);
});
