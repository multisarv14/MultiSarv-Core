import assert from "node:assert/strict";
import { test } from "node:test";

import { GOOGLE_SCOPES, mailText, maskCodes, plainFields, plainValue } from "./sarviApps.js";

test("DEV-000265: other apps' Firestore values read as plain JSON", () => {
  assert.equal(plainValue({ stringValue: "RealtySarv" }), "RealtySarv");
  assert.equal(plainValue({ integerValue: "42" }), 42);
  assert.equal(plainValue({ nullValue: null }), null);
  assert.equal(plainValue({ bytesValue: "AAAA" }), "[bytes]");
  assert.equal(plainValue({ referenceValue: "projects/realtysarv/databases/(default)/documents/users/u1" }), "users/u1");
  assert.deepEqual(plainFields({ name: { stringValue: "A" }, tags: { arrayValue: { values: [{ stringValue: "x" }, { booleanValue: true }] } }, addr: { mapValue: { fields: { city: { stringValue: "Pune" } } } } }), { name: "A", tags: ["x", true], addr: { city: "Pune" } });
});

test("DEV-000265: Gmail text is read plain, sign-in codes are hidden, scopes are read only", () => {
  const b64 = (t: string) => Buffer.from(t).toString("base64url");
  assert.equal(mailText({ mimeType: "multipart/alternative", parts: [{ mimeType: "text/html", body: { data: b64("<p>Hi</p>") } }, { mimeType: "text/plain", body: { data: b64("Hi there") } }] }), "Hi there");
  assert.equal(mailText({ mimeType: "text/html", body: { data: b64("<style>x{}</style><p>Demo<br>Friday</p>") } }).trim(), "Demo\nFriday");
  assert.equal(maskCodes("Your OTP is 482913"), "Your OTP is [code hidden]");
  assert.equal(maskCodes("Invoice 48291 is paid"), "Invoice 48291 is paid");
  for (const s of GOOGLE_SCOPES) assert.match(s, /readonly$/);
});
