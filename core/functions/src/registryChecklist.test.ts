/** DEV-000244: the setup checklist never says "done" without data, nor "missing" for what was not read. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { buildChecklist, type ChecklistInput, type ChecklistKey, type CheckResource } from "./registryChecklist.js";

const empty: ChecklistInput = {
  project: { id: "demo", name: "Demo", firebaseProjectId: "demo-fb" },
  resources: [],
  read: { gcp: false, github: false, play: false, asc: false },
  chat: { linked: null, sameName: null },
  panel: { builtIn: false, connected: false },
  mismatches: [],
  manual: {},
  now: new Date("2026-12-25"),
};
const res = (type: string, name: string, metadata: Record<string, unknown> = {}, over: Partial<CheckResource> = {}): CheckResource => ({
  provider: "gcp",
  type,
  name,
  parent: "demo-fb",
  metadata,
  dataStatus: "verified",
  mapping: { status: "mapped", projectId: "demo", suggested: null },
  ...over,
});
const run = (over: Partial<ChecklistInput>) => {
  const items = buildChecklist({ ...empty, ...over });
  return Object.fromEntries(items.map((i) => [i.key, i])) as Record<ChecklistKey, (typeof items)[number]>;
};
const allRead = { gcp: true, github: true, play: true, asc: true };
const cloud = (reads?: Record<string, string>) => res("gcpProject", "Demo", { projectId: "demo-fb", billingEnabled: true, billingStatus: "verified", firebase: true, firebaseStatus: "verified", functionsStatus: "verified", reads });
const everyPart = { web: "verified", android: "verified", ios: "verified", hosting: "verified", firestore: "verified", sql: "notAvailable", rtdb: "notAvailable" };

test("with nothing read, nothing is done", () => {
  const c = run({});
  assert.deepEqual(Object.values(c).filter((i) => i.status === "done"), []);
  for (const k of ["repo", "cloud", "billing", "database", "web", "domain", "android", "ios", "mapping", "firebaseApps", "gcpConnection", "facebook"] as const) assert.equal(c[k].status, "notChecked", k);
  assert.equal(c.chat.status, "missing");
  assert.equal(c.panel.status, "missing");
});

test("an unread list is not missing; a read and empty one is", () => {
  const old = run({ read: allRead, resources: [cloud()] });
  assert.equal(old.database.status, "notChecked");
  assert.equal(old.web.status, "notChecked");
  assert.equal(old.gcpConnection.status, "notChecked");
  const fresh = run({ read: allRead, resources: [cloud(everyPart)] });
  for (const k of ["database", "web", "domain", "android", "ios"] as const) assert.equal(fresh[k].status, "missing", k);
  assert.equal(fresh.cloud.status, "done");
  assert.equal(fresh.billing.status, "done");
  assert.equal(fresh.gcpConnection.status, "done");
});

test("store status is matched by package, not only registered", () => {
  const android = res("firebaseApp", "Demo", { platform: "android", packageName: "com.demo", projectId: "demo-fb" });
  const play = res("playApp", "Demo", { packageName: "com.demo", live: true, liveVersion: "1.2" }, { provider: "play", parent: null, mapping: { status: "pending", projectId: null, suggested: null } });
  assert.equal(run({ resources: [android], read: { ...allRead, play: false } }).android.status, "notChecked");
  assert.equal(run({ resources: [android], read: allRead }).android.status, "missing");
  assert.equal(run({ resources: [android, play], read: allRead }).android.status, "done");
});

test("chat is done only for the linked group, never by name or by hand", () => {
  assert.equal(run({ chat: { linked: null, sameName: "Demo" } }).chat.status, "notChecked");
  assert.equal(run({ chat: { linked: { name: "Other name", members: ["A", "B"] }, sameName: null } }).chat.status, "done");
  assert.equal(run({ chat: { linked: "gone", sameName: "Demo" } }).chat.status, "missing");
  assert.equal(run({ manual: { chat: { status: "done", note: "x", byName: "Owner", at: null } } }).chat.status, "missing");
});

test("a suggested store app with no Firebase registration is not called missing", () => {
  const over = { provider: "asc", parent: null, mapping: { status: "suggested", projectId: null, suggested: "demo" } };
  const resources = [cloud(everyPart), res("playApp", "Demo", { packageName: "com.demo", live: true }, over), res("iosApp", "Demo", { bundleId: "com.demo", stage: "Live" }, over)];
  const c = run({ read: allRead, resources });
  assert.equal(c.android.status, "notChecked");
  assert.equal(c.ios.status, "notChecked");
  // Store not read: nothing is said to be missing.
  assert.equal(run({ read: { ...allRead, asc: false }, resources: [cloud(everyPart)] }).ios.status, "notChecked");
});

test("Firebase apps are done only with web, Android and iOS in one project", () => {
  const app = (platform: string) => res("firebaseApp", platform, { platform, projectId: "demo-fb" });
  const two = [cloud(everyPart), app("web"), app("android")];
  assert.equal(run({ read: allRead, resources: two }).firebaseApps.status, "missing");
  assert.equal(run({ read: allRead, resources: [cloud(), app("web")] }).firebaseApps.status, "notChecked");
  assert.equal(run({ read: allRead, resources: [...two, app("ios")] }).firebaseApps.status, "done");
});

test("domain is done only with a known, future expiry", () => {
  const domain = res("domain", "app.demo.com");
  const rdap = (expiry: string | null) => res("domain", "demo.com", { expiry }, { provider: "rdap", mapping: { status: "pending", projectId: null, suggested: null } });
  assert.equal(run({ resources: [domain] }).domain.status, "notChecked");
  assert.equal(run({ resources: [domain, rdap("2027-08-01T00:00:00Z")] }).domain.status, "done");
  assert.equal(run({ resources: [domain, rdap("2026-01-01T00:00:00Z")] }).domain.status, "missing");
});

test("a hand entry fills gaps and marks not applicable, but does not replace data", () => {
  const entry = (status: "done" | "missing" | "na") => ({ status, note: "facebook.com/demo", byName: "Owner", at: null });
  assert.equal(run({ manual: { facebook: entry("done") } }).facebook.status, "done");
  assert.equal(run({ manual: { ios: entry("na") } }).ios.status, "na");
  assert.equal(run({ panel: { builtIn: false, connected: true }, manual: { panel: entry("missing") } }).panel.status, "done");
});
