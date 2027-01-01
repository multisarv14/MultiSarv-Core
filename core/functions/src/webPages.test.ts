import assert from "node:assert/strict";
import { test } from "node:test";

import { browser, BROWSER_NOTE, pagesForChat, pagesToOpen, webPagesLook, webPagesPrompt } from "./webPages.js";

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

test("DEV-000265: browser: a site named earlier opens again when the latest message asks about its page", () => {
  assert.deepEqual(pagesForChat("tyacha page parat bagh", ["multisarv.com var bagh", "thanks"]), ["https://multisarv.com/"]);
  assert.deepEqual(pagesForChat("kiti users ahet?", ["multisarv.com var bagh"]), []);
  assert.deepEqual(pagesForChat("realtyconnect.web.app bagh", ["multisarv.com"]), ["https://realtyconnect.web.app/"]);
});

test("DEV-000265: browser: screenshots go to Sarvi as pictures, and Sarvi is told it has a browser", async () => {
  const before = browser.open;
  try {
    browser.open = async (urls) => urls.map((url) => ({ url, title: "MultiSarv", text: "Home", shot: "AAAA" }));
    const look = await webPagesLook(["https://multisarv.com/"]);
    assert.match(look.text, /\(screenshot attached\)/);
    assert.deepEqual(look.shots[1], { type: "image", mediaType: "image/jpeg", data: "AAAA" });
    assert.deepEqual(await webPagesLook([]), { text: "", shots: [] });
    assert.match(BROWSER_NOTE, /you have a real web browser/);
    assert.match(BROWSER_NOTE, /yes/);
  } finally {
    browser.open = before;
  }
});
