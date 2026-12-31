import assert from "node:assert/strict";
import { test } from "node:test";

import { browser, pagesToOpen, webPagesPrompt } from "./webPages.js";

test("DEV-000265: browser: which pages a message opens", () => {
  assert.deepEqual(pagesToOpen("check https://multisarv.com/about, and realtyconnect.web.app"), ["https://multisarv.com/about", "https://realtyconnect.web.app/"]);
  assert.deepEqual(pagesToOpen("http://localhost:5000/x and http://169.254.169.254/"), []);
  assert.deepEqual(pagesToOpen("how many users?"), []);
  assert.equal(pagesToOpen("a.com b.com c.com d.com").length, 3);
});

test("DEV-000265: browser: the pages' text goes to Sarvi as information; a failure is said, never thrown", async () => {
  const before = browser.open;
  try {
    browser.open = async (urls) => urls.map((url) => ({ url, title: "MultiSarv", text: "Home | Products | password: hunter2" }));
    const p = await webPagesPrompt("multisarv.com var bagh");
    assert.match(p, /^WEB PAGES \(opened just now/);
    assert.match(p, /https:\/\/multisarv\.com\/\nTitle: MultiSarv\nHome \| Products/);
    browser.open = async () => {
      throw new Error("no chromium");
    };
    assert.match(await webPagesPrompt("multisarv.com"), /browser could not start/);
    assert.equal(await webPagesPrompt("no site here"), "");
  } finally {
    browser.open = before;
  }
});
