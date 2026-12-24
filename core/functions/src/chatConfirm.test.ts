import assert from "node:assert/strict";
import { test } from "node:test";

import { isClearNo, isClearYes } from "./chatConfirm.js";

const ID = "DEV-000012";

test("a clear yes releases", () => {
  for (const s of ["yes", "Yes.", "  हो ", "होय", "ho kar", "ok kar", "go ahead!", "yes DEV-000012"]) assert.equal(isClearYes(s, ID), true, s);
});

test("anything else does not release", () => {
  for (const s of ["", "ok", "no", "नाही", "yes?", "yes but not now", "हो नाही", "not yes", "live कर", "yes DEV-000013", "what is in it", "👍"])
    assert.equal(isClearYes(s, ID), false, s);
});

test("a bare no is recognised", () => {
  for (const s of ["no", "No.", "नाही", "नको", "cancel"]) assert.equal(isClearNo(s), true, s);
  assert.equal(isClearNo("no, also add a comment"), false);
});
