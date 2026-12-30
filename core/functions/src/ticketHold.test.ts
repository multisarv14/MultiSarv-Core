import assert from "node:assert/strict";
import { test } from "node:test";
import { discardPlan, holdPlan, resumePlan, questionAnswer, questionOpen, mayMessage } from "./ticketHold.js";

test("an open question takes a message from Master only (Send back / resume would answer it)", () => {
  const asked = { status: "failed", askCeo: "Delete the old data?" };
  assert.equal(mayMessage(asked, false), false);
  assert.equal(mayMessage(asked, true), true);
  assert.equal(mayMessage({ status: "done", blockedCommand: "npm run migrate" }, false), false);
  assert.equal(mayMessage({ status: "preview" }, false), true);
});

test("Hold never rejects: every task status gives none / stop / busy", () => {
  for (const status of ["preview", "approved", "failed", "done", "working", "routing", "rejected", "needsProject"]) {
    assert.notEqual(holdPlan({ status }) as string, "reject", status);
  }
  assert.equal(holdPlan({ status: "preview" }), "none"); // UAT: keep branch + preview, only the ticket status changes
  assert.equal(holdPlan({ status: "working" }), "stop"); // running: stop safely, branch kept
  assert.equal(holdPlan({ status: "preview", pending: { action: "changes" } }), "busy");
  assert.equal(holdPlan(null), "none");
});

test("Hold takes an Approved task out of the deploy queue, work kept", () => {
  assert.equal(holdPlan({ status: "approved" }), "unqueue");
  assert.equal(holdPlan({ status: "approved", needsRunner: true }), "busy");
});

test("Hold -> In Process continues the same task; new task only when it really ended", () => {
  assert.equal(resumePlan({ status: "preview" }), "continue");
  assert.equal(resumePlan({ status: "failed" }), "continue");
  assert.equal(resumePlan({ status: "done" }), "continue");
  assert.equal(resumePlan({ status: "rejected" }), "new");
  assert.equal(resumePlan({ status: "deployed" }), "new");
  assert.equal(resumePlan(null), "new");
  assert.equal(resumePlan({ status: "working" }), "busy");
});

test("Discard deletes the branch only after confirmation", () => {
  assert.equal(discardPlan({ status: "preview" }, false), "needsConfirm");
  assert.equal(discardPlan({ status: "preview" }, true), "reject");
  assert.equal(discardPlan({ status: "working" }, true), "none");
  assert.equal(discardPlan({ status: "preview", needsRunner: true }, true), "busy");
  assert.equal(discardPlan(null, true), "none");
});

test("an open yes / no question takes a short answer", () => {
  assert.equal(questionOpen({ status: "failed", askCeo: "Delete the old data?" }), true);
  assert.equal(questionOpen({ status: "done", blockedCommand: "npm run migrate" }), true);
  assert.equal(questionOpen({ status: "failed" }), false);
  assert.equal(questionOpen({ status: "done" }), false);
  assert.equal(questionOpen({ status: "preview", blockedCommand: "old" }), false);
  assert.equal(questionOpen(null), false);
});

test("DEV-000260: a task waiting for your answer is a question, not a failure", () => {
  const waiting = { status: "waitingYou", askCeo: "Delete the old data?" };
  assert.equal(questionOpen(waiting), true);
  assert.equal(mayMessage(waiting, false), false);
  assert.equal(resumePlan(waiting), "continue"); // the answer continues the same task / branch
  assert.equal(discardPlan(waiting, true), "reject");
  assert.equal(holdPlan(waiting), "none");
});

test("DEV-000260: a short chat answer to the open question goes to Sarvi as it is meant", () => {
  const waiting = { status: "waitingYou", askCeo: "Delete the old data?" };
  assert.equal(questionAnswer(waiting, "yes", "yes"), "yes");
  assert.equal(questionAnswer(waiting, "no", "no"), "no, do not do that step");
  assert.equal(questionAnswer(waiting, "ho", "yes"), "yes");
  assert.equal(questionAnswer(waiting, "nako", "no"), "nako");
  assert.equal(questionAnswer(waiting, "make it blue", null), null);
  assert.equal(questionAnswer({ status: "preview" }, "yes", "yes"), null);
});
