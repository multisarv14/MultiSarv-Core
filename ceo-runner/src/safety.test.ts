/** DEV-000235: the runner's safety rules — the CEO's yes, and rules / index handling on deploy (`npm test`). */
import assert from "node:assert/strict";
import { test } from "node:test";

// The modules under test load the Admin SDK, which needs a credential path to import. It is never read: no call is made.
process.env.GOOGLE_APPLICATION_CREDENTIALS = "/nonexistent";
const { askedYes, isYes, workSoFar } = await import("./selfcheck.ts");
const { isInfraError, isRulesFile, publishesRules, splitRules, withIndexes } = await import("./release.ts");

test("only a clear yes counts as the CEO's yes", () => {
  for (const reply of ["yes", "Yes, do it", "ok", "approved", "ho", "हो", "हाँ", "go ahead"]) assert.equal(isYes(reply), true, reply);
  for (const reply of ["no", "nako", "नाही", "नहीं", "maybe", "why?", "okra", "don't, yes later", ""]) assert.equal(isYes(reply), false, reply);
});

test("the agent's question is read from the marker line only", () => {
  assert.equal(askedYes("Stopped.\nCEO_YES_NEEDED: Delete the old data?"), "Delete the old data?");
  assert.equal(askedYes("Should I delete the old data?"), null);
});

test("DEV-000260: the work so far is kept without the question line", () => {
  assert.equal(workSoFar("Added the new screen.\nCEO_YES_NEEDED: Delete the old data?"), "Added the new screen.");
  assert.equal(workSoFar("CEO_YES_NEEDED: Delete the old data?"), null);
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

test("deploy-all lists only functions that index.ts exports (testApi stopped DEV-000244, 30 Dec 2026)", async () => {
  const { allFunctionNames } = await import("./release.ts");
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "fns-"));
  const src = path.join(root, "core", "functions", "src");
  fs.mkdirSync(src, { recursive: true });
  const w = (f: string, t: string) => fs.writeFileSync(path.join(src, f), t);
  w("index.ts", ['export * from "./a.js";', 'export { onChat } from "./chat.js";', "export const own = callable(async () => 1);"].join("\n"));
  w("a.ts", 'export const aOne = callable(async () => 1);\nexport * from "./b.js";');
  w("b.ts", "export const bOne = onSchedule(\"every day\", async () => {});");
  w("chat.ts", "export const onChat = onDocumentCreated(\"x/{id}\", async () => {});\nexport const notExported = callable(async () => 1);");
  w("testEnv.ts", "export const testApi = onCall(async () => 1);");
  assert.deepEqual(allFunctionNames(root, "core")?.sort(), ["aOne", "bOne", "onChat", "own"]);
  fs.rmSync(root, { recursive: true, force: true });
});

test("a function Firebase does not know is dropped from the deploy, not the whole deploy stopped", async () => {
  const { dropUnmatched } = await import("./release.ts");
  const cmd = "cd core && firebase deploy --only functions:core:regOverview,functions:core:testApi,firestore:indexes --project multisarv-core";
  const out = "\u001b[1mError:\u001b[22m No function matches the filter: core:testApi";
  assert.deepEqual(dropUnmatched(cmd, out), {
    cmd: "cd core && firebase deploy --only functions:core:regOverview,firestore:indexes --project multisarv-core",
    dropped: ["functions:core:testApi"],
  });
  assert.equal(dropUnmatched(cmd, "Error: Failed to update function regOverview"), null);
  assert.deepEqual(dropUnmatched("firebase deploy --only functions:core:testApi --project p", out), { cmd: "", dropped: ["functions:core:testApi"] });
});
