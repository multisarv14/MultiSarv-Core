import assert from "node:assert/strict";
import { test } from "node:test";
import { alertsFor, prefsOf, type AlertTicket } from "./ownerAlerts.js";

test("prefs: default all on, only an explicit false switches off", () => {
  assert.deepEqual(prefsOf(undefined), { ready: true, live: true, apk: true, closed: true, blocked: true });
  assert.equal(prefsOf({ apk: false }).apk, false);
  assert.equal(prefsOf({ apk: false }).ready, true);
});

test("status moves give one alert each, with the reason on Hold", () => {
  const ev = (a: AlertTicket, b: AlertTicket) => alertsFor(a, b, "Added X. Done.").map((x) => `${x.event}:${x.headline}`);
  assert.deepEqual(ev({ status: "uat" }, { status: "readyForApproval" }), ["ready:Ready for Approval"]);
  assert.equal(alertsFor({ status: "uat" }, { status: "readyForApproval" }, "Added X.")[0]!.line, "Added X.");
  assert.deepEqual(ev({ status: "approved" }, { status: "live" }), ["live:Live"]);
  assert.deepEqual(ev({ status: "live" }, { status: "closed" }), ["closed:Closed"]);
  assert.deepEqual(ev({ status: "inProcess" }, { status: "hold", holdReason: "liveFailed" }), ["blocked:Hold - Live failed"]);
  assert.deepEqual(ev({ status: "hold", holdReason: "waitingYou" }, { status: "hold", holdReason: "fixError" }), ["blocked:Hold - Fix error"]);
  assert.deepEqual(ev({ status: "open", title: "a" }, { status: "open", title: "b" }), []);
});

test("web live and APK states", () => {
  const ev = (a: AlertTicket, b: AlertTicket) => alertsFor(a, b, null).map((x) => x.headline);
  assert.deepEqual(ev({ status: "approved", release: { web: "pending" } }, { status: "approved", release: { web: "live" } }), ["Web live"]);
  assert.deepEqual(ev({ status: "approved", release: { web: "pending" } }, { status: "live", release: { web: "live" } }), ["Live"]);
  assert.deepEqual(ev({ apkBuild: { state: "building" } }, { apkBuild: { state: "ready" } }), ["APK ready"]);
  const f = alertsFor({ apkBuild: { state: "building" } }, { apkBuild: { state: "failed", reason: "gradle error" } }, null);
  assert.equal(f[0]!.line, "APK build failed: gradle error");
  assert.deepEqual(ev({ apkBuild: { state: "queued" } }, { apkBuild: { state: "building" } }), []);
});
