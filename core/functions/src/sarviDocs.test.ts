import assert from "node:assert/strict";
import { test } from "node:test";

import { DOC_MARKS, docLine, docsPrompt, splitDocs } from "./sarviDocs.js";

test("DEV-000265: documents: a DOC block is taken out of the reply and a marker left in its place", () => {
  const r = splitDocs("हा plan आहे.\nDOC: **Launch plan**\n# Week 1\n- Demo\nTODO: not an action here\nENDDOC\nतपासून सांगा.");
  assert.equal(r.blocks.length, 1);
  assert.deepEqual(r.blocks[0], { kind: "doc", title: "Launch plan", body: "# Week 1\n- Demo\nTODO: not an action here" });
  assert.equal(r.text, "हा plan आहे.\n\u0000DOC0\u0000\nतपासून सांगा.");
});

test("DEV-000265: pages: a fenced HTML body is unwrapped; an empty block is dropped; no END line = no document", () => {
  const r = splitDocs("PAGE: Home mockup\n```html\n<!doctype html><p>Hi</p>\n```\nENDPAGE\nDOC: Empty\n\nENDDOC");
  assert.deepEqual(r.blocks, [{ kind: "page", title: "Home mockup", body: "<!doctype html><p>Hi</p>" }]);
  assert.equal(splitDocs("DOC: Half\nno end").blocks.length, 0);
});

test("DEV-000265: the link line opens the document in the app", () => {
  assert.equal(docLine("doc", "Plan [v2]", "abc123", false), "📄 [Plan v2](/ceo?doc=abc123)");
  assert.equal(docLine("page", "Home", "x9", true), "🌐 [Home](/ceo?doc=x9) (updated)");
});

test("DEV-000265: the prompt explains documents and carries this chat's newest bodies", () => {
  assert.equal(docsPrompt(null), "");
  const p = docsPrompt([{ id: "a", kind: "doc", title: "Plan", body: "Step 1", chat: "c", updatedAt: 2 }]);
  assert.match(p, /DOC: <title>/);
  assert.match(p, /- DOC: Plan\nStep 1\n\(end of Plan\)/);
});

test("DEV-000265: while streaming, only the marker lines are hidden", () => {
  assert.equal("DOC: Plan\n# A\nENDDOC".replace(DOC_MARKS, "").trim(), "# A");
});
