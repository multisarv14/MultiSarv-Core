/** DEV-000235: the runner's safety rules — the CEO's yes, and rules / index handling on deploy (`npm test`). */
import assert from "node:assert/strict";
import { test } from "node:test";

// The modules under test load the Admin SDK, which needs a credential path to import. It is never read: no call is made.
process.env.GOOGLE_APPLICATION_CREDENTIALS = "/nonexistent";
const { askedYes, isYes } = await import("./selfcheck.ts");
const { isInfraError, isRulesFile, publishesRules, splitRules, withIndexes } = await import("./release.ts");

test("only a clear yes counts as the CEO's yes", () => {
  for (const reply of ["yes", "Yes, do it", "ok", "approved", "ho", "हो", "हाँ", "go ahead"]) assert.equal(isYes(reply), true, reply);
  for (const reply of ["no", "nako", "नाही", "नहीं", "maybe", "why?", "okra", "don't, yes later", ""]) assert.equal(isYes(reply), false, reply);
});

test("the agent's question is read from the marker line only", () => {
  assert.equal(askedYes("Stopped.\nCEO_YES_NEEDED: Delete the old data?"), "Delete the old data?");
  assert.equal(askedYes("Should I delete the old data?"), null);
});

test("rules and index files are recognised", () => {
  for (const file of ["core/firestore.rules", "storage.rules", "core/firestore.indexes.json"]) assert.equal(isRulesFile(file), true, file);
  assert.equal(isRulesFile("core/functions/src/rules.ts"), false);
});

test("rules wait for the website; functions and indexes go now", () => {
  const cmd = "cd core && firebase deploy --only functions,firestore,storage --project p";
  assert.deepEqual(splitRules(cmd), {
    now: "cd core && firebase deploy --only functions,firestore:indexes --project p",
    later: "cd core && firebase deploy --only firestore:rules,storage --project p",
  });
  assert.deepEqual(splitRules("firebase deploy --project p"), { now: null, later: "firebase deploy --project p" });
  assert.equal(publishesRules("firebase deploy --only functions"), false);
  assert.equal(withIndexes("firebase deploy --only firestore:rules"), "firebase deploy --only firestore:rules,firestore:indexes");
});

test("quota and network failures are not treated as a code fault", () => {
  assert.equal(isInfraError("HTTP 429 RESOURCE_EXHAUSTED"), true);
  assert.equal(isInfraError("getaddrinfo ENOTFOUND host"), true);
  assert.equal(isInfraError("SyntaxError: Unexpected token"), false);
});

test("helper exports do not hide the function list (deploy quota, Dec 2026)", async () => {
  const { functionNames } = await import("./release.ts");
  const src = [
    "export const KIND_MAP = Object.fromEntries([]);",
    "export const readTicket = async (id: string) => id;",
    "export const addTicketComment = callable(async () => null);",
    "export const nightly = onSchedule(\"every day\", async () => {});",
  ].join("\n");
  assert.deepEqual(functionNames(src), ["addTicketComment", "nightly"]);
  assert.equal(functionNames("export const x = someWrapper(() => 1);"), null);
});
