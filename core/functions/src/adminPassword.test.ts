/** Master sets a user's password: the pure checks (no database, no Auth). */
import assert from "node:assert/strict";
import { test } from "node:test";
import { newPasswordProblem, setPasswordTargetProblem, signOutAfterSet } from "./adminPassword.js";
import { SARVI_UID } from "./shared.js";

test("new password: 8 to 128 characters, kept exactly as typed", () => {
  assert.equal(newPasswordProblem("abcd1234"), null);
  assert.equal(newPasswordProblem("a b c d 1 2"), null);
  assert.equal(newPasswordProblem("x".repeat(128)), null);
  assert.equal(newPasswordProblem("short1"), "weakPassword");
  assert.equal(newPasswordProblem("x".repeat(129)), "weakPassword");
  assert.equal(newPasswordProblem(undefined), "weakPassword");
  assert.equal(newPasswordProblem(12345678), "weakPassword");
  assert.equal(newPasswordProblem(" abcd1234"), "passwordSpaces");
  assert.equal(newPasswordProblem("abcd1234 "), "passwordSpaces");
});

test("target: a real, active account with an email, never Sarvi", () => {
  const ok = { exists: true, email: "u@multisarv.com", disabled: false };
  assert.equal(setPasswordTargetProblem("u1", ok), null);
  assert.equal(setPasswordTargetProblem(SARVI_UID, ok), "sarviNoPassword");
  assert.equal(setPasswordTargetProblem("u1", { ...ok, exists: false }), "adminNotFound");
  assert.equal(setPasswordTargetProblem("u1", { ...ok, email: null }), "adminNotFound");
  assert.equal(setPasswordTargetProblem("u1", { ...ok, disabled: true }), "resetDisabledUser");
});

test("other users are signed out everywhere; Master's own screen stays signed in", () => {
  assert.equal(signOutAfterSet("master", "u1"), true);
  assert.equal(signOutAfterSet("master", "master"), false);
});
