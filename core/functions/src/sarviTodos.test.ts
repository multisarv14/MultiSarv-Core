import assert from "node:assert/strict";
import { test } from "node:test";

import { splitTodos, todosPrompt } from "./sarviTodos.js";

test("DEV-000265: open items: TODO lines are read and dropped from the reply", () => {
  const r = splitTodos(
    [
      "ठीक आहे, हे लक्षात ठेवलं.",
      'TODO: {"title":"Decide JobSarv launch date","state":"waitingYou","note":"after the demo"}',
      '**TODO_SET:** {"id":"abc123XYZ","state":"blocked","note":"no key"}',
      "TODO_DONE: def456UVW",
      "TODO: not json",
    ].join("\n"),
  );
  assert.equal(r.text, "ठीक आहे, हे लक्षात ठेवलं.");
  assert.deepEqual(r.add, [{ title: "Decide JobSarv launch date", state: "waitingYou", note: "after the demo" }]);
  assert.deepEqual(r.set, [{ id: "abc123XYZ", state: "blocked", note: "no key" }]);
  assert.deepEqual(r.done, ["def456UVW"]);
});

test("DEV-000265: open items prompt lists the items with ids and states", () => {
  const p = todosPrompt([{ id: "abc123", title: "Pick a logo", state: "waitingOther", note: "designer", chat: null, updatedAt: 0 }]);
  assert.match(p, /- \[abc123\] Pick a logo \(waiting on someone else: designer\)/);
  assert.match(todosPrompt([]), /No open items\./);
});
