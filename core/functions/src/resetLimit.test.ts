import assert from "node:assert/strict";
import { test } from "node:test";

import { clientIp, LIMITS, take, type Counter } from "./resetLimit.js";
import { safeError, smtpSecrets } from "./resetLog.js";

test("a failed send is logged with its code and without secrets, link, email or number", () => {
  const url = "smtps://no-reply%40example.com:s3cr%23et@smtp.example.com:465";
  const e = Object.assign(new Error(`Invalid login s3cr#et ${url} for a@b.com 9876543210 https://x.test/?oobCode=abc`), { code: "EAUTH", responseCode: 535 });
  const out = safeError(e, smtpSecrets(url));
  assert.equal(out.code, "EAUTH");
  assert.equal(out.responseCode, 535);
  assert.match(out.message, /^Invalid login/);
  for (const bad of ["s3cr", "example.com", "a@b.com", "9876543210", "oobCode"]) assert.ok(!out.message.includes(bad), bad);
});

test("a key parse error does not quote the key", () => {
  let thrown: unknown;
  try {
    JSON.parse("PRIVATE-KEY-DATA");
  } catch (e) {
    thrown = e;
  }
  assert.ok(!safeError(thrown).message.includes("PRIVATE"));
});

const T = 1_000_000_000_000;

test("first request is allowed", () => {
  assert.deepEqual(take(undefined, LIMITS.number, T), { start: T, count: 1, last: T });
});

test("same number again within 60 s is refused, after 60 s allowed", () => {
  const one = take(undefined, LIMITS.number, T)!;
  assert.equal(take(one, LIMITS.number, T + 59_000), null);
  assert.equal(take(one, LIMITS.number, T + 60_000)?.count, 2);
});

test("5 per number per 24 h, then allowed again in the next window", () => {
  let c: Counter | undefined;
  for (let i = 0; i < 5; i++) c = take(c, LIMITS.number, T + i * 61_000)!;
  assert.equal(c!.count, 5);
  assert.equal(take(c, LIMITS.number, T + 10 * 61_000), null);
  assert.equal(take(c, LIMITS.number, T + LIMITS.number.windowMs)?.count, 1);
});

test("10 per IP per hour", () => {
  let c: Counter | undefined;
  for (let i = 0; i < 10; i++) c = take(c, LIMITS.ip, T + i)!;
  assert.equal(take(c, LIMITS.ip, T + 100), null);
});

test("a record from before this change ({ at, uid }) does not block", () => {
  assert.equal(take({} as Counter, LIMITS.number, T)?.count, 1);
});

test("a faked x-forwarded-for entry does not change the caller's IP", () => {
  assert.equal(clientIp("1.1.1.1, 9.9.9.9", "10.0.0.1"), "9.9.9.9");
  assert.equal(clientIp(undefined, "10.0.0.1"), "10.0.0.1");
  assert.equal(clientIp(undefined, undefined), "unknown");
});
