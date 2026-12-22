import assert from "node:assert/strict";
import { test } from "node:test";
import { releaseOf } from "./releaseStage.js";

test("merged and waiting for the website / APK = pending", () => {
  assert.deepEqual(releaseOf({ status: "deployed", webPending: true, apkPending: true }), { web: "pending", apk: "pending", apkUrl: null });
});

test("released = live; the APK link is kept", () => {
  const r = releaseOf({ status: "deployed", webPending: false, liveAt: new Date(), apkPending: false, apkAt: new Date(), apkUrl: "https://x/app.apk" });
  assert.deepEqual(r, { web: "live", apk: "live", apkUrl: "https://x/app.apk" });
});

test("merged and nothing to release = none (a real 'not needed')", () => {
  assert.deepEqual(releaseOf({ status: "deployed", webPending: false, apkPending: false }), { web: "none", apk: "none", apkUrl: null });
});

test("old task with no release flags = not recorded (null), never 'not needed'", () => {
  assert.deepEqual(releaseOf({ status: "deployed" }), { web: null, apk: null, apkUrl: null });
  assert.deepEqual(releaseOf({ status: "preview" }), { web: null, apk: null, apkUrl: null });
});

test("web live but APK still to build (DEV-000220 case): chips read live + pending", () => {
  assert.deepEqual(releaseOf({ status: "deployed", webPending: false, liveAt: new Date(), apkPending: true }), { web: "live", apk: "pending", apkUrl: null });
});
