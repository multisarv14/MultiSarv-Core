/** DEV-000265: what Sarvi's workspace never carries — secret fields and credential-like text (`npm test`). */
import assert from "node:assert/strict";
import { test } from "node:test";

import { MASKED, maskText, maskValue, SECRET_FIELD } from "./eyesMask.js";

test("secret field names are dropped, whatever they hold", () => {
  for (const k of ["password", "newPassword", "passwd", "token", "pushTokens", "fcmToken", "secret", "clientSecret", "apiKey", "api_key", "privateKey", "key", "encKey", "otp", "otpCode", "credentials", "cookie", "sessionId", "session"]) {
    assert.ok(SECRET_FIELD.test(k), k);
  }
  for (const k of ["name", "email", "role", "status", "keywords", "projectAccess", "updatedAt", "title"]) assert.ok(!SECRET_FIELD.test(k), k);

  const out = maskValue({
    name: "Asha",
    email: "asha@example.com",
    password: "hunter2",
    pushTokens: ["abc"],
    nested: { apiKey: "x", ok: 1, deeper: [{ clientSecret: "y", label: "kept" }] },
    sessionCookie: "s",
  }) as Record<string, unknown>;
  assert.deepEqual(out, { name: "Asha", email: "asha@example.com", nested: { ok: 1, deeper: [{ label: "kept" }] } });
  assert.ok(!JSON.stringify(out).includes("hunter2"));
});

test("credential-like text is masked wherever it is", () => {
  const values = [
    "sk-ant-oat01-abcDEF_123-xyz",
    "ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123",
    "github_pat_11ABCDEFG0123456789_abcdefghijklmnop",
    "AIzaSyA1234567890abcdefghijklmnopqrs",
    "ya29.a0AfH6SMBxxxxxxxxxxxxxxxxxxxxxxx",
    "AKIAABCDEFGHIJKLMNOP",
    "xoxb-1234567890-abcdefghij",
    "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnopqrstuv",
  ];
  for (const v of values) {
    const t = maskText(`the value is ${v} here`);
    assert.ok(!t.includes(v), v);
    assert.ok(t.includes(MASKED), v);
    assert.ok(t.startsWith("the value is "), v);
  }
  // A PEM block hides the whole text.
  assert.equal(maskText("x\n-----BEGIN PRIVATE KEY-----\nMIIE...\n-----END PRIVATE KEY-----"), MASKED);
  // In a stored value too, also inside arrays and under harmless names.
  const out = JSON.stringify(maskValue({ note: "token is ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123", list: ["sk-ant-api03-zzz"] }));
  assert.ok(!out.includes("ghp_ABC") && !out.includes("sk-ant-api03"), out);
  // Plain text stays.
  assert.equal(maskText("DEV-000265 is live; see core-data/users.json"), "DEV-000265 is live; see core-data/users.json");
});

test("Firestore values become plain JSON: times in IST, long text and lists cut", () => {
  const ts = { toDate: () => new Date("2026-12-30T10:00:00Z") };
  const out = maskValue({ at: ts, d: new Date("2026-12-30T10:00:00Z"), long: "a".repeat(5000), many: Array.from({ length: 80 }, (_, i) => i), bytes: Buffer.from("x") }) as Record<string, unknown>;
  assert.match(String(out.at), /30 Dec 2026.*15:30 IST/);
  assert.equal(out.at, out.d);
  assert.ok(String(out.long).length <= 1501);
  assert.equal((out.many as unknown[]).length, 51);
  assert.equal(out.bytes, "[bytes]");
});
