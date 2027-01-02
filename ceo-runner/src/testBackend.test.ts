import assert from "node:assert/strict";
import { test } from "node:test";

import { deploysFunctions, testFunctionDeploys } from "./testBackend.ts";

test("test backend follows every live functions deploy, once per folder", () => {
  const ran = [
    "cd core && firebase deploy --only functions:core:finSaveInvoice,functions:core:finInvoice,firestore:rules,firestore:indexes --project multisarv-core",
    "cd core && firebase deploy --only functions:core:finSummary --project multisarv-core",
  ];
  assert.deepEqual(testFunctionDeploys(ran, (d) => d === "core"), [
    "cd core && firebase deploy --only functions --config firebase.test.json --project multisarv-core --non-interactive",
  ]);
});

test("no test config, rules only, or already a test deploy → nothing", () => {
  assert.deepEqual(testFunctionDeploys(["cd core && firebase deploy --only functions:core:x --project p"], () => false), []);
  assert.deepEqual(testFunctionDeploys(["cd core && firebase deploy --only firestore:rules,storage --project p"], () => true), []);
  assert.equal(deploysFunctions("cd core && firebase deploy --only functions --config firebase.test.json --project p"), false);
  assert.equal(deploysFunctions("cd core && firebase deploy --project p"), true);
  assert.equal(deploysFunctions("npm run build"), false);
});
