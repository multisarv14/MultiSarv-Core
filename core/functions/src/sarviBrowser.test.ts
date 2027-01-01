import assert from "node:assert/strict";
import { test } from "node:test";

import { BROWSER_MCP, browserMcpConfig, eyesArgs } from "./claudeCode.js";
import { isPlainYes, splitSubmitAsk } from "./sarviBrowser.js";
import { allowedUrl, NEVER_PRESS, SECRET_FIELD, TOOLS } from "./sarviBrowserMcp.js";

test("DEV-000265: browser tools open only the named sites, never local or internal addresses", () => {
  assert.equal(allowedUrl("https://multisarv.com/about", ["multisarv.com"]), true);
  assert.equal(allowedUrl("https://www.multisarv.com/", ["multisarv.com"]), true);
  assert.equal(allowedUrl("https://core.multisarv.com/", ["multisarv.com"]), true);
  assert.equal(allowedUrl("https://evil-multisarv.com/", ["multisarv.com"]), false);
  assert.equal(allowedUrl("https://google.com/", ["multisarv.com"]), false);
  assert.equal(allowedUrl("http://127.0.0.1:8080/", ["multisarv.com"]), false);
  assert.equal(allowedUrl("file:///etc/passwd", ["multisarv.com"]), false);
  assert.equal(allowedUrl("http://metadata.google.internal/", ["google.internal"]), false);
});

test("DEV-000265: log in, pay, delete are never pressed; secret fields never typed into", () => {
  for (const w of ["Log in", "Sign up", "Pay now", "Place order", "Delete account", "Checkout"]) assert.match(w, NEVER_PRESS);
  for (const w of ["Contact us", "Search", "Pricing", "Next page"]) assert.doesNotMatch(w, NEVER_PRESS);
  for (const w of ["password", "card-number cc-number", "otp", "cvv"]) assert.match(w, SECRET_FIELD);
  for (const w of ["name", "email", "message", "pincode"]) assert.doesNotMatch(w, SECRET_FIELD);
  assert.deepEqual(TOOLS.map((t) => t.name), ["open", "look", "screenshot", "click", "type", "select", "scroll", "back"]);
});

test("DEV-000265: the send-a-form ask and the owner's plain yes", () => {
  const r = splitSubmitAsk("मी form भरला.\nSUBMIT_ASK: https://www.multisarv.com/contact | contact form with your name");
  assert.equal(r.text, "मी form भरला.");
  assert.deepEqual(r.ask, { host: "multisarv.com", what: "contact form with your name" });
  assert.equal(splitSubmitAsk("SUBMIT_ASK: not a site").ask, null);
  for (const y of ["हो", "ho", "Yes", "submit kar", "पाठव", "ok."]) assert.equal(isPlainYes(y), true, y);
  for (const n of ["ho ka?", "nako", "हो पण थांब", "नाही", "yes but change the email address first and then send it please"]) assert.equal(isPlainYes(n), false, n);
});

test("DEV-000265: Claude Code gets the browser server and may use only its tools", () => {
  const cfg = JSON.parse(browserMcpConfig(["multisarv.com"], "multisarv.com"));
  const s = cfg.mcpServers["sarvi-browser"];
  assert.equal(s.command, process.execPath);
  assert.match(s.args[0], /sarviBrowserMcp\.js$/);
  assert.deepEqual(s.env, { SARVI_SITES: "multisarv.com", SARVI_SUBMIT_HOST: "multisarv.com" });
  const args = eyesArgs("/tmp/h", "/tmp/sarvi-eyes/ws", ["multisarv.com"], true);
  assert.match(args[args.indexOf("--allowedTools") + 1], new RegExp(BROWSER_MCP));
  assert.doesNotMatch(eyesArgs("/tmp/h", "/tmp/sarvi-eyes/ws", ["multisarv.com"])[3], new RegExp(BROWSER_MCP));
});
