/** DEV-000265: every APK build gets a higher build number; the version name stays pubspec's (`npm test`). */
import assert from "node:assert/strict";
import { test } from "node:test";

import { apkBuildNumber, apkVersionFlags, pubspecVersionName } from "./apkVersion.ts";

test("the build number goes up with time and stays a valid Android versionCode", () => {
  assert.equal(apkBuildNumber(new Date("2027-01-01T00:00:00Z")), 525_600);
  const a = apkBuildNumber(new Date("2026-12-30T10:00:00Z"));
  const b = apkBuildNumber(new Date("2026-12-30T10:01:00Z"));
  assert.ok(b > a && a > 4, "higher than the old fixed +4");
  assert.equal(apkBuildNumber(new Date("2020-01-01T00:00:00Z")), 1);
  assert.ok(apkBuildNumber(new Date("9999-01-01T00:00:00Z")) < 2_100_000_000);
});

test("the version name comes from pubspec.yaml", () => {
  assert.equal(pubspecVersionName("name: x\nversion: 1.2.0+4\n"), "1.2.0");
  assert.equal(pubspecVersionName("version: '2.0.1'"), "2.0.1");
  assert.equal(pubspecVersionName("name: x"), null);
  const at = new Date("2027-01-01T00:00:00Z");
  assert.equal(apkVersionFlags("version: 1.2.0+4", at), " --build-number=525600 --dart-define=APP_BUILD=525600 --dart-define=APP_VERSION=1.2.0");
  assert.equal(apkVersionFlags(null, at), " --build-number=525600 --dart-define=APP_BUILD=525600");
});
