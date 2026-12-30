import assert from "node:assert/strict";
import { test } from "node:test";

import { addQueued, joinTexts, MAX_JOINED, MAX_QUEUED, queuedOf, removeQueued, replying, taskBusy } from "./discussQueue.js";

test("a chat is busy only until its time runs out", () => {
  assert.equal(replying(null, 1000), false);
  assert.equal(replying(new Date(2000), 1000), true);
  assert.equal(replying({ toMillis: () => 500 }, 1000), false);
});

test("Sarvi working means the task only queues", () => {
  for (const s of ["routing", "working", "deploying", "releasing"]) assert.equal(taskBusy({ status: s }), true);
  for (const s of ["preview", "approved", "failed", "deployed", "done"]) assert.equal(taskBusy({ status: s }), false);
  assert.equal(taskBusy({ status: "preview", waiting: true }), true);
});

test("waiting messages keep their order and their lines", () => {
  const list = queuedOf([
    { id: "b", text: "second\nline two", at: 20 },
    { id: "a", text: "first", at: 10 },
    { id: "", text: "no id", at: 5 },
    { id: "c", text: "   ", at: 30 },
    null,
  ]);
  assert.deepEqual(list.map((x) => x.id), ["a", "b"]);
  assert.equal(joinTexts([...list.map((x) => x.text), "third"]), "first\n\nsecond\nline two\n\nthird");
});

test("none replaces another; remove takes out just one; the list has a limit", () => {
  let list = queuedOf([]);
  list = addQueued(list, { id: "1", text: "same", at: 1 }) || list;
  list = addQueued(list, { id: "2", text: "same", at: 2 }) || list;
  assert.equal(list.length, 2);
  assert.deepEqual(removeQueued(list, "1").map((x) => x.id), ["2"]);
  const full = Array.from({ length: MAX_QUEUED }, (_, i) => ({ id: String(i), text: "x", at: i }));
  assert.equal(addQueued(full, { id: "z", text: "y", at: 99 }), false);
});

test("a very long turn is cut, never dropped", () => {
  assert.equal(joinTexts(["a".repeat(MAX_JOINED), "b"]).length, MAX_JOINED);
  assert.equal(joinTexts(["", "  "]), "");
});

test("DEV-000264: a waiting message keeps the files sent with it; a bad path is dropped", () => {
  const f = { path: "ceo/uid1/batch01/a.png", name: "a.png", type: "image/png", size: 3 };
  assert.deepEqual(queuedOf([{ id: "a", text: "see", at: 1, files: [f, { path: "../x" }] }, { id: "b", text: "no files", at: 2 }]), [
    { id: "a", text: "see", at: 1, files: [f] },
    { id: "b", text: "no files", at: 2 },
  ]);
});
