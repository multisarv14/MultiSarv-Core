import assert from "node:assert/strict";
import { test } from "node:test";
import { closeWaitsFor, releaseOf, webIsOut } from "./releaseStage.js";

test("DEV-000233: a released task has nothing left for Make Live; an unreleased one does", () => {
  assert.equal(webIsOut({ status: "deployed", webPending: false, liveAt: new Date() }), true);
  assert.equal(webIsOut({ status: "releasing", webPending: false }), true);
  assert.equal(webIsOut({ status: "deployed", webPending: true }), false);
  assert.equal(webIsOut({ status: "approved", webPending: false }), false);
  assert.equal(webIsOut({ status: "deployed" }), false);
});

test("DEV-000252: a Live ticket closes unless the release or a needed APK is still missing", () => {
  assert.equal(closeWaitsFor(null, undefined), null);
  assert.equal(closeWaitsFor({ status: "deployed", webPending: false, apkPending: false }, undefined), null);
  assert.equal(closeWaitsFor({ status: "deployed", webPending: false, apkPending: true }, "now"), "apk");
  assert.equal(closeWaitsFor({ status: "deployed", webPending: false, apkPending: true }, "none"), null);
  assert.equal(closeWaitsFor({ status: "deployed", webPending: true }, "now"), "release");
  assert.equal(closeWaitsFor({ status: "preview" }, undefined), "release");
  assert.equal(closeWaitsFor({ status: "waitingLimit" }, undefined), "release");
  assert.equal(closeWaitsFor({ status: "failed" }, undefined), "release");
  assert.equal(closeWaitsFor({ status: "failed", deployedAt: new Date(), webPending: false }, undefined), null);
});

test("webIsOut: merged with nothing waiting for the website = Make Live has nothing to deploy", () => {
  assert.equal(webIsOut({ status: "deployed", webPending: false, liveAt: new Date() }), true);
  assert.equal(webIsOut({ status: "deployed", webPending: false, apkPending: true }), true);
  assert.equal(webIsOut({ status: "deployed", webPending: true }), false);
  assert.equal(webIsOut({ status: "preview" }), false);
});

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
