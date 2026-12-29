/** DEV-000233: the deploy report never says "closed", and matches the status the ticket gets (`npm test`). */
import assert from "node:assert/strict";
import { test } from "node:test";

import { releaseLines } from "./releaseLine.ts";

test("website still to release: the ticket stays Approved", () => {
  assert.deepEqual(releaseLines(true, false), ['The ticket stays Approved until "Web live" is done.']);
});

test("nothing waits for the website: the ticket goes Live; a pending APK is said", () => {
  assert.deepEqual(releaseLines(false, true), ["Nothing waits for the website — the ticket goes Live.", "A new APK is still to be built."]);
});

test("no combination says the ticket is closed", () => {
  for (const web of [true, false]) for (const apk of [true, false]) assert.doesNotMatch(releaseLines(web, apk).join(" "), /closed/i);
});
