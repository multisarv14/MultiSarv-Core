/** DEV-000239: Claude Code answer / error parsing for Sarvi chat. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { answerOf, redact, splitRules } from "./claudeCode.js";

test("answer text is returned", () => {
  assert.equal(answerOf(0, JSON.stringify({ result: " Hello ", is_error: false }), ""), "Hello");
});

test("Claude's own error message is kept", () => {
  assert.throws(() => answerOf(1, JSON.stringify({ result: "Invalid bearer token", is_error: true }), ""), /exit 1: Invalid bearer token/);
  assert.throws(() => answerOf(127, "", "spawn failed"), /exit 127: spawn failed/);
  assert.throws(() => answerOf(0, "", ""), /no output/);
});

test("a key never appears in an error", () => {
  const key = "sk-ant-oat01-abcDEF_123-xyz";
  assert.equal(redact(`bad ${key}.`), "bad sk-ant-***.");
  assert.throws(
    () => answerOf(1, "", `token ${key} rejected`),
    (e: Error) => !e.message.includes("abcDEF"),
  );
});

test("remember / forget lines are taken out of the reply", () => {
  assert.deepEqual(splitRules("Saved.\nREMEMBER: Reply in Marathi\nFORGET: abc123"), { text: "Saved.", remember: ["Reply in Marathi"], forget: ["abc123"] });
  assert.deepEqual(splitRules("I remember: nothing."), { text: "I remember: nothing.", remember: [], forget: [] });
});
