import assert from "node:assert/strict";
import { test } from "node:test";

import { clientIp, LIMITS, take, type Counter } from "./resetLimit.js";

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
