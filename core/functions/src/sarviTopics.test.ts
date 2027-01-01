import assert from "node:assert/strict";
import { test } from "node:test";

import { splitNotes, topicPrompt } from "./sarviTopics.js";

test("DEV-000265: topic notes: NOTE / UNNOTE lines are read and dropped from the reply", () => {
  const r = splitNotes("ठीक आहे.\n**NOTE:** Launch JobSarv after the demo\nUNNOTE: 2\nUNNOTE: x");
  assert.equal(r.text, "ठीक आहे.");
  assert.deepEqual(r.add, ["Launch JobSarv after the demo"]);
  assert.deepEqual(r.drop, [2]);
});

test("DEV-000265: topic prompt numbers the notes; none for a chat Sarvi cannot see", () => {
  assert.equal(topicPrompt(null), "");
  const p = topicPrompt({ topic: true, notes: ["Use blue", "No ads"] });
  assert.match(p, /topic the owner pinned/);
  assert.match(p, /1\. Use blue\n2\. No ads/);
});
