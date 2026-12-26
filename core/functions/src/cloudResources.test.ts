/** Cloud cost control: what Pause saves and stops, and that Resume restores exactly that. Google is faked. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { pauseAll, resumeAll, scanProject, setBillingAccount, type Gcp } from "./cloudResources.js";

const RUN = "projects/demo-proj/locations/asia-south1/services";
const JOB = "projects/demo-proj/locations/asia-south1/jobs";
const AUTO = { minInstanceCount: 2 };

/** A tiny Google: resources with state; every non-GET call is recorded. */
function fake(apis = ["cloudscheduler", "run", "compute", "sqladmin"]) {
  const writes: string[] = [];
  const state = {
    jobs: { on: "ENABLED", off: "PAUSED" } as Record<string, string>,
    services: { web: AUTO, api: undefined, stopped: { scalingMode: "MANUAL" } } as Record<string, unknown>,
    vms: { up: "RUNNING", down: "TERMINATED" } as Record<string, string>,
    sql: { main: "ALWAYS" } as Record<string, string>,
    fail: "",
  };
  const ok = (data: unknown) => ({ status: 200, data });
  const gcp: Gcp = async (method, url, body) => {
    const path = url.split("?")[0];
    const name = path.split("/").pop()!.split(":")[0];
    if (method !== "GET") writes.push(`${method} ${path.split("/").slice(-2).join("/")}`);
    if (state.fail && method !== "GET" && path.includes(state.fail)) return { status: 403, data: { error: { message: "denied" } } };
    if (url.includes("serviceusage")) return ok({ services: apis.map((a) => ({ config: { name: `${a}.googleapis.com` } })) });
    if (path.endsWith("/locations")) return ok({ locations: [{ locationId: "asia-south1" }] });
    if (url.includes("cloudscheduler")) {
      if (method === "GET" && path.endsWith("/jobs")) return ok({ jobs: Object.entries(state.jobs).map(([n, s]) => ({ name: `${JOB}/${n}`, state: s })) });
      if (method === "POST") state.jobs[name] = path.endsWith(":pause") ? "PAUSED" : "ENABLED";
      return ok({ state: state.jobs[name] });
    }
    if (url.includes("run.googleapis")) {
      if (method === "GET" && path.endsWith("/services")) return ok({ services: Object.entries(state.services).map(([n, scaling]) => ({ name: `${RUN}/${n}`, scaling })) });
      if (method === "PATCH") state.services[name] = (body as { scaling?: unknown }).scaling;
      return ok({ done: true, scaling: state.services[name] });
    }
    if (url.includes("compute")) {
      if (path.endsWith("/aggregated/instances"))
        return ok({ items: { "zones/asia-south1-a": { instances: Object.entries(state.vms).map(([n, status]) => ({ name: n, status })) } } });
      if (method === "POST") {
        state.vms[path.split("/").slice(-2)[0]] = name === "stop" ? "TERMINATED" : "RUNNING";
        return ok({ status: "DONE" });
      }
      return ok({ status: state.vms[name] });
    }
    if (url.includes("sqladmin")) {
      if (path.endsWith("/instances")) return ok({ items: Object.entries(state.sql).map(([n, p]) => ({ name: n, settings: { activationPolicy: p } })) });
      if (method === "PATCH") state.sql[name] = (body as { settings: { activationPolicy: string } }).settings.activationPolicy;
      return ok({ status: "DONE", settings: { activationPolicy: state.sql[name] } });
    }
    return { status: 404, data: {} };
  };
  return { gcp, state, writes };
}

const waits = () => ({ deadline: Date.now() + 1000, sleep: async () => {} });

test("pause stops only what was running and resume restores it exactly", async () => {
  const { gcp, state, writes } = fake();
  const before = structuredClone(state);
  const { resources } = await scanProject(gcp, "demo-proj");
  assert.deepEqual(resources.map((r) => r.name), ["on", "web", "api", "up", "main"]);
  assert.equal(writes.length, 0, "scan changes nothing");
  assert.deepEqual(await pauseAll(gcp, resources, waits()), []);
  assert.equal(state.jobs.on, "PAUSED");
  assert.deepEqual(state.services.web, { scalingMode: "MANUAL", manualInstanceCount: 0 });
  assert.equal(state.vms.up, "TERMINATED");
  assert.equal(state.sql.main, "NEVER");
  const out = await resumeAll(gcp, resources, waits());
  assert.deepEqual(out, { failures: [], gone: [], left: [] });
  assert.deepEqual(state, before);
  assert.ok(!writes.some((w) => w.startsWith("DELETE")));
});

test("a failed restore stays saved for the next resume", async () => {
  const { gcp, state } = fake();
  const { resources } = await scanProject(gcp, "demo-proj");
  await pauseAll(gcp, resources, waits());
  state.fail = "compute";
  const out = await resumeAll(gcp, resources, waits());
  assert.deepEqual(out.left.map((r) => r.name), ["up"]);
  assert.match(out.failures[0], /VM up.*403: denied/);
  assert.equal(state.jobs.on, "ENABLED");
});

test("APIs that are off are not asked; an API error is not swallowed", async () => {
  assert.deepEqual((await scanProject(fake([]).gcp, "demo-proj")).resources, []);
  const broken: Gcp = async () => ({ status: 403, data: { error: { message: "denied" } } });
  await assert.rejects(scanProject(broken, "demo-proj"), /403: denied/);
});

/** App Engine, a 1st gen function, a GKE cluster and a managed instance group, one of each. */
function fakeMore() {
  const C = "https://compute.googleapis.com/compute/v1/projects/demo-proj/zones/z-a";
  const state = {
    app: "SERVING",
    flex: "SERVING",
    fn: { minInstances: 2, ingressSettings: "ALLOW_ALL" } as Record<string, unknown>,
    nodes: 3,
    autoscaling: { enabled: true, minNodeCount: 1, maxNodeCount: 5 } as unknown,
    ssdPoolTouched: false,
    mig: { [`${C}/instances/a`]: "RUNNING", [`${C}/instances/b`]: "TERMINATED" } as Record<string, string>,
    scaler: "ON",
  };
  const ok = (data: unknown) => ({ status: 200, data });
  const done = () => ok({ done: true, status: "DONE" });
  const gcp: Gcp = async (method, url, body) => {
    const b = body as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const path = url.split("?")[0];
    if (url.includes("serviceusage")) {
      return ok({ services: ["cloudfunctions", "appengine", "container", "compute", "redis"].map((a) => ({ config: { name: `${a}.googleapis.com` } })) });
    }
    if (url.includes("cloudfunctions")) {
      const fn = { name: "projects/demo-proj/locations/asia-south1/functions/old", httpsTrigger: {}, ...state.fn };
      if (method === "PATCH") Object.assign(state.fn, b);
      return path.endsWith("/functions") ? ok({ functions: [fn] }) : done();
    }
    if (url.includes("appengine")) {
      if (path.endsWith("/services")) return ok({ services: [{ id: "default" }] });
      if (path.endsWith("/versions")) return ok({ versions: [{ id: "v1", name: "apps/demo-proj/services/default/versions/v1", env: "flexible", servingStatus: state.flex }] });
      const key = path.endsWith("/versions/v1") ? "flex" : "app";
      if (method !== "PATCH") return ok({ servingStatus: state[key] });
      state[key] = b.servingStatus;
      return done();
    }
    if (url.includes("container")) {
      if (path.includes("/nodePools/ssd")) state.ssdPoolTouched = true;
      if (path.endsWith(":setSize")) state.nodes = b.nodeCount;
      if (path.endsWith(":setAutoscaling")) state.autoscaling = b.autoscaling;
      if (!path.endsWith("/clusters")) return done();
      const main = { name: "main", autoscaling: state.autoscaling, instanceGroupUrls: [`${C}/instanceGroupManagers/gke-main`] };
      return ok({ clusters: [{ name: "c1", location: "z-a", nodePools: [main, { name: "ssd", config: { localSsdCount: 1 } }] }] });
    }
    if (path.endsWith("/aggregated/instanceGroupManagers")) return ok({ items: { "zones/z-a": { instanceGroupManagers: [{ name: "web" }, { name: "gke-main" }] } } });
    if (path.endsWith("/aggregated/autoscalers")) {
      const scaler = { name: "web-scaler", target: `${C}/instanceGroupManagers/web`, autoscalingPolicy: { mode: state.scaler } };
      return ok({ items: { "zones/z-a": { autoscalers: [scaler] } } });
    }
    if (path.endsWith("/aggregated/instances")) return ok({ items: {} });
    if (path.endsWith("/instanceGroupManagers/gke-main")) return ok({ targetSize: state.nodes });
    if (path.endsWith("/listManagedInstances")) return ok({ managedInstances: Object.entries(state.mig).map(([instance, instanceStatus]) => ({ instance, instanceStatus })) });
    if (path.endsWith("/stopInstances")) for (const i of b.instances) state.mig[i] = "TERMINATED";
    if (path.endsWith("/startInstances")) for (const i of b.instances) state.mig[i] = "RUNNING";
    if (path.endsWith("/autoscalers") && method === "PATCH") state.scaler = b.autoscalingPolicy.mode;
    return done();
  };
  return { gcp, state };
}

test("App Engine, 1st gen functions, GKE and instance groups are paused and restored exactly", async () => {
  const { gcp, state } = fakeMore();
  const before = structuredClone(state);
  const { resources, skipped } = await scanProject(gcp, "demo-proj");
  assert.deepEqual(resources.map((r) => r.kind), ["fn1", "aeflex", "appengine", "gke", "mig"]);
  assert.ok(skipped.some((x) => x.includes("Redis")));
  assert.ok(skipped.some((x) => x.includes("local SSD")));
  assert.deepEqual(await pauseAll(gcp, resources, waits()), []);
  assert.deepEqual(state.fn, { minInstances: 0, ingressSettings: "ALLOW_INTERNAL_ONLY" });
  assert.equal(state.app, "USER_DISABLED");
  assert.equal(state.flex, "STOPPED");
  assert.equal(state.nodes, 0);
  assert.deepEqual(state.autoscaling, { enabled: false });
  assert.deepEqual(Object.values(state.mig), ["TERMINATED", "TERMINATED"]);
  assert.equal(state.scaler, "OFF");
  assert.equal(state.ssdPoolTouched, false);
  assert.deepEqual(await resumeAll(gcp, resources, waits()), { failures: [], gone: [], left: [] });
  assert.deepEqual(state, before);
});

test("unlinking billing fails when Google still reports it on", async () => {
  await assert.rejects(setBillingAccount(async () => ({ status: 200, data: { billingEnabled: true } }), "demo-proj", ""));
  await assert.rejects(setBillingAccount(async () => ({ status: 400, data: { error: { message: "quota" } } }), "demo-proj", "billingAccounts/X"), /quota/);
});
