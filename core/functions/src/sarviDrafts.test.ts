import assert from "node:assert/strict";
import { test } from "node:test";

import { applyDrafts, DRAFT_MARKS, draftHead } from "./sarviDrafts.js";

test("DEV-000265: drafts: a DRAFT block becomes the card fence with one JSON line", () => {
  const out = applyDrafts("हा draft:\nDRAFT: email | sumit@example.com | Demo on Friday\nHi Sumit,\n\nThe demo moves to Friday.\nRamshree\nENDDRAFT");
  const [before, fence, json, close] = out.split("\n");
  assert.equal(before, "हा draft:");
  assert.equal(fence, "```sarvi-draft");
  assert.equal(close, "```");
  assert.deepEqual(JSON.parse(json), { kind: "email", to: "sumit@example.com", subject: "Demo on Friday", body: "Hi Sumit,\n\nThe demo moves to Friday.\nRamshree" });
});

test("DEV-000265: drafts: kinds, no subject outside email, no block without an end", () => {
  assert.deepEqual(draftHead("WhatsApp | 9876543210 | x"), { kind: "whatsapp", to: "9876543210", subject: "x" });
  assert.equal(draftHead("letter").kind, "message");
  const j = JSON.parse(applyDrafts("DRAFT: sms | 98 | Hi\nSee you\nENDDRAFT").split("\n")[1]);
  assert.equal(j.subject, "");
  assert.equal(applyDrafts("DRAFT: sms\nno end"), "DRAFT: sms\nno end");
});

test("DEV-000265: drafts: marker lines hidden while streaming", () => {
  assert.equal("DRAFT: email | a | b\nHello\nENDDRAFT".replace(DRAFT_MARKS, "").trim(), "Hello");
});
