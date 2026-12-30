/** DEV-000262: Sarvi's READY line and its "Checks run" list. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { checksOf, formatChecks, readinessOf } from "./ready.ts";

const reply = (...tail: string[]) => ["What changed:", "- The label now says Added by the runner.", "", ...tail].join("\n");

test("READY: yes with passing checks is ready", () => {
  const r = readinessOf(reply("Checks run:", "- npm test → pass", "- npx tsc --noEmit → pass", "", "READY: yes"));
  assert.equal(r.ready, true);
  assert.equal(r.reason, "");
  assert.deepEqual(r.checks, [
    { command: "npm test", ok: true },
    { command: "npx tsc --noEmit", ok: true },
  ]);
});

test("READY: no keeps Sarvi's reason", () => {
  const r = readinessOf(reply("Checks run:", "- npm test → fail", "", "READY: no — two tests still fail in the ticket list"));
  assert.equal(r.ready, false);
  assert.equal(r.reason, "two tests still fail in the ticket list");
  assert.deepEqual(r.checks, [{ command: "npm test", ok: false }]);
});

test("markdown around the READY line is ignored", () => {
  assert.equal(readinessOf("done\n**READY:** no - blocked on a secret").ready, false);
  assert.equal(readinessOf("done\n`READY: yes`").ready, true);
  assert.equal(readinessOf("done\nready: No.").reason, "Sarvi did not say why.");
});

test("no READY line = today's behaviour (null)", () => {
  assert.equal(readinessOf(reply("All good.")).ready, null);
  assert.equal(readinessOf("READY: not sure").ready, null);
  assert.equal(readinessOf("I am ready: yes I think").ready, null);
});

test("a failed check beats READY: yes", () => {
  const r = readinessOf(reply("Checks run:", "- npm run build → pass", "- node --test src/a.test.ts → fail", "READY: yes"));
  assert.equal(r.ready, false);
  assert.match(r.reason, /node --test src\/a\.test\.ts/);
});

test("the last READY line wins", () => {
  assert.equal(readinessOf("READY: no — first try failed\nfixed it\nREADY: yes").ready, true);
});

test("check lines in other shapes", () => {
  assert.deepEqual(checksOf("Checks run:\n* `npm test -- --run` -> passed\n- flutter analyze: ok\n- npm run lint — failed (3 errors)\n- npm run e2e"), [
    { command: "npm test -- --run", ok: true },
    { command: "flutter analyze", ok: true },
    { command: "npm run lint", ok: false },
    { command: "npm run e2e", ok: null },
  ]);
  assert.deepEqual(checksOf("Checks run:\n- none\n\nREADY: yes"), []);
  assert.deepEqual(checksOf("No list here"), []);
  assert.deepEqual(checksOf("## Checks run\n\n- npm test → pass\n\nREADY: yes"), [{ command: "npm test", ok: true }]);
});

test("the CEO sees the checks in plain words", () => {
  assert.equal(formatChecks([]), "🧪 Checks run: Sarvi listed none.");
  assert.equal(formatChecks([{ command: "npm test", ok: true }, { command: "npm run lint", ok: false }]), "🧪 Checks run:\n✅ pass — npm test\n❌ fail — npm run lint");
});
