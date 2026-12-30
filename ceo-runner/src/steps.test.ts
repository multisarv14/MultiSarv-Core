/** DEV-000259: the plain checklist the CEO sees while Sarvi works (`npm test`). */
import assert from "node:assert/strict";
import { test } from "node:test";

import { areaOf, commandStep, MAX_STEPS, stepOf, StepList } from "./steps.ts";

const cwd = "/w";
const tool = (name: string, input: Record<string, unknown>) => stepOf({ type: "tool_use", name, input }, cwd)?.text ?? null;

test("tool use becomes a plain step", () => {
  assert.equal(tool("Read", { file_path: "/w/src/a.ts" }), "Reading the code");
  assert.equal(tool("Grep", { pattern: "x" }), "Reading the code");
  assert.equal(tool("Edit", { file_path: "/w/src/pages/master/Ceo.tsx" }), "Changing the Sarvi page");
  assert.equal(tool("Write", { file_path: "/w/mobile/lib/features/ceo/ceo_view.dart" }), "Changing the mobile app");
  assert.equal(tool("Bash", { command: "npm test" }), "Running the tests");
  assert.equal(tool("Bash", { command: "npx tsc --noEmit" }), "Checking the build");
  assert.equal(tool("Bash", { command: "git push origin x" }), "Saving the work");
  assert.equal(tool("Bash", { command: "echo hi" }), null);
  assert.equal(tool("TodoWrite", {}), null);
});

test("areas read as everyday words", () => {
  assert.equal(areaOf("src/pages/master/CeoChanges.tsx"), "the Sarvi changes page");
  assert.equal(areaOf("core/firestore.rules"), "the database rules");
  assert.equal(areaOf("src/i18n/messages/ceo.ts"), "the translations");
  assert.equal(areaOf("ceo-runner/src/steps.ts"), "the Sarvi runner");
  assert.equal(areaOf("src/api/ceo.test.ts"), "the tests");
  assert.equal(areaOf("src/components/ui/Button.tsx"), "the button part");
  assert.equal(areaOf("src/lib/format.ts"), "the format code");
  assert.equal(commandStep("flutter analyze"), "Checking the build");
});

test("Sarvi's own STEP line wins, one line, no markdown", () => {
  const h = stepOf({ type: "text", text: "Ok.\nSTEP: Reading the ticket\nsome text\n**STEP:** Changing the `Sarvi` page" }, cwd);
  assert.deepEqual(h, { text: "Changing the Sarvi page", own: true });
  assert.equal(stepOf({ type: "text", text: "no steps here" }, cwd), null);
});

test("repeats collapse; the step before becomes done", () => {
  const s = new StepList();
  s.start("Reading the code");
  s.start("Reading the code");
  s.start("Changing the Sarvi page");
  s.start("Reading the code"); // reading while changing: no new step
  s.start("Running the tests");
  assert.deepEqual(s.list, [
    { text: "Reading the code", state: "done" },
    { text: "Changing the Sarvi page", state: "done" },
    { text: "Running the tests", state: "doing" },
  ]);
  s.start("Changing the Sarvi page"); // seen before → moves to the end again
  assert.deepEqual(
    s.list.map((x) => x.text),
    ["Reading the code", "Running the tests", "Changing the Sarvi page"],
  );
});

test("planned steps wait at the end until they start", () => {
  const s = new StepList();
  s.start("Getting the code ready", { runner: true });
  s.plan(["Running the checks", "Saving the work"]);
  s.start("Changing the Sarvi page");
  assert.deepEqual(s.list.map((x) => `${x.text}:${x.state}`), ["Getting the code ready:done", "Changing the Sarvi page:doing", "Running the checks:todo", "Saving the work:todo"]);
  s.start("Running the checks", { runner: true });
  assert.deepEqual(s.list.map((x) => `${x.text}:${x.state}`), ["Getting the code ready:done", "Changing the Sarvi page:done", "Running the checks:doing", "Saving the work:todo"]);
});

test("finish: success marks all done and drops unstarted plans; failure marks the step in progress", () => {
  const ok = new StepList();
  ok.start("Reading the code");
  ok.plan(["Saving the work"]);
  ok.finish(false);
  assert.deepEqual(ok.list, [{ text: "Reading the code", state: "done" }]);
  const bad = new StepList();
  bad.start("Reading the code");
  bad.start("Running the tests");
  bad.plan(["Saving the work"]);
  bad.finish(true);
  assert.deepEqual(bad.list.map((x) => x.state), ["done", "failed", "todo"]);
});

test("once Sarvi writes its own steps, guessed reading / changing steps stop; runner and test steps still show", () => {
  const s = new StepList();
  s.start("Reading the ticket", { own: true });
  assert.equal(s.start("Reading the code"), false);
  assert.equal(s.start("Changing the Sarvi page"), false);
  assert.equal(s.start("Running the tests"), true);
  assert.equal(s.start("Saving the work", { runner: true }), true);
});

test("the list stays short, keeping the first step", () => {
  const s = new StepList();
  for (let i = 0; i < 20; i++) s.start(`Step ${i}`, { own: true });
  assert.equal(s.list.length, MAX_STEPS);
  assert.equal(s.list[0].text, "Step 0");
  assert.equal(s.list.at(-1)?.text, "Step 19");
});
