/** DEV-000239: chat changes — what is read from Claude's reply, what counts as yes, what Sarvi tickets refuse. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { answerIn, sarviBlock, sarviEffect, splitAction, type ChatAction } from "./chatActions.js";

test("one comment / assign / status action is read; nothing else", () => {
  const r = splitAction('OK\nACTION: {"type":"status","id":"dev-000180","status":"hold"}\nACTION: {"type":"comment","id":"DEV-000181","text":"x"}');
  assert.deepEqual(r, { text: "OK", action: { type: "status", id: "DEV-000180", status: "hold", holdReason: "waitingYou" }, found: 2 });
  for (const bad of ['{"type":"create","id":"DEV-000001","title":"t"}', '{"type":"status","id":"DEV-000001","status":"deploy"}', '{"type":"comment","id":"x/y","text":"t"}', "not json"]) {
    assert.equal(splitAction(`ACTION: ${bad}`).action, null, bad);
  }
});

test("only a clear whole-message yes confirms", () => {
  for (const yes of ["yes", "Yes.", " हो ", "होय!", "haan", "ho kar", "હા"]) assert.equal(answerIn(yes), "yes", yes);
  for (const no of ["no", "नाही", "nako", "Cancel"]) assert.equal(answerIn(no), "no", no);
  for (const other of ["ok", "yes but change the text", "ho ka?", "don't say yes", ""]) assert.equal(answerIn(other), null, other);
});

test("on a Sarvi ticket only what would start code work is refused", () => {
  const comment: ChatAction = { type: "comment", id: "DEV-000001", text: "t" };
  const assign: ChatAction = { type: "assign", id: "DEV-000001", assignee: "me" };
  const status = (s: string, cancel?: boolean): ChatAction => ({ type: "status", id: "DEV-000001", status: s, cancel });
  const on = (st: string, over: object = {}) => ({ onSarvi: true, status: st, toSarvi: false, hasTask: true, queued: false, ...over });

  // Reassign / unassign, Hold, approve, cancel, review moves: allowed.
  for (const st of ["open", "inProcess", "readyForApproval", "approved", "hold", "live"]) assert.equal(sarviBlock(assign, on(st)), null, st);
  for (const st of ["open", "inProcess", "uat", "readyForApproval", "approved", "live"]) assert.equal(sarviBlock(status("hold"), on(st)), null, st);
  assert.equal(sarviBlock(status("approved"), on("readyForApproval")), null);
  assert.equal(sarviBlock(status("readyForApproval"), on("uat")), null);
  assert.equal(sarviBlock(status("inProcess"), on("readyForApproval")), null);
  assert.equal(sarviBlock(status("closed", true), on("hold")), null);
  assert.equal(sarviBlock(status("closed"), on("live")), null);
  // Would start code work: refused.
  assert.ok(sarviBlock(assign, on("open", { toSarvi: true })));
  assert.ok(sarviBlock(assign, { ...on("open", { toSarvi: true }), onSarvi: false }));
  assert.ok(sarviBlock(status("inProcess"), on("hold")));
  assert.ok(sarviBlock(status("inProcess"), on("open")));
  assert.ok(sarviBlock(status("inProcess"), on("uat", { hasTask: false })));
  assert.ok(sarviBlock(status("hold"), on("inProcess", { queued: true })));
  assert.ok(sarviBlock(comment, on("uat")));
  assert.equal(sarviBlock(comment, on("live")), null);
});

test("the question says what happens to Sarvi's task", () => {
  const hold: ChatAction = { type: "status", id: "DEV-000001", status: "hold" };
  assert.match(sarviEffect(hold, "stop", false)!, /stops Sarvi's current run/);
  assert.match(sarviEffect({ type: "assign", id: "DEV-000001", assignee: "me" }, "unqueue", true)!, /out of the deploy queue/);
  assert.equal(sarviEffect(hold, "none", false), null);
});
