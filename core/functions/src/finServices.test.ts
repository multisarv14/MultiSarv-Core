import assert from "node:assert/strict";
import { test } from "node:test";

import { isSac, SERVICE_SEED, SERVICE_UNITS } from "./finServices.js";

test("DEV-000269: starter services have unique ids, real SAC codes and known units", () => {
  assert.ok(SERVICE_SEED.length >= 15);
  assert.equal(new Set(SERVICE_SEED.map((s) => s.id)).size, SERVICE_SEED.length);
  for (const s of SERVICE_SEED) {
    assert.match(s.sac, /^998\d{3}$/, s.name);
    assert.ok(SERVICE_UNITS.includes(s.unit), s.name);
    assert.ok(s.name.trim() && s.group.trim(), s.id);
  }
  assert.ok(SERVICE_SEED.some((s) => /Play Store/.test(s.name)));
  assert.ok(SERVICE_SEED.some((s) => /App Store/.test(s.name)));
});

test("DEV-000269: SAC check", () => {
  assert.ok(isSac(""));
  assert.ok(isSac("998314"));
  assert.ok(!isSac("99AB"));
  assert.ok(!isSac("123"));
});
