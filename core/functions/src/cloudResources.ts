/**
 * Cloud cost control: which costly resources of a Google Cloud project Pause stops, and how Resume puts each one back.
 * Pause deletes no disk or database. Pure (the HTTP call is passed in), so it is unit-tested.
 *
 * Covered: Cloud Scheduler jobs (paused), Cloud Run services incl. 2nd gen functions (manual scaling 0 = disabled),
 * 1st gen functions (no minimum instances, HTTP internal only), App Engine (app disabled, flexible versions stopped),
 * GKE Standard node pools (0 nodes), managed instance groups and other Compute Engine VMs (stopped), Cloud SQL
 * instances (activation policy NEVER). Memorystore (Redis) and GKE Autopilot have no stop and are only reported.
 */

export type Method = "GET" | "POST" | "PATCH" | "PUT";
/** One authenticated Google API call. `status` 0 = no answer. */
export type Gcp = (method: Method, url: string, body?: unknown) => Promise<{ status: number; data: unknown }>;

export type Kind = "scheduler" | "fn1" | "run" | "aeflex" | "appengine" | "gke" | "mig" | "vm" | "sql";

/** A resource Pause changes, with the state it had before. Stored in Firestore before anything is stopped. */
export interface Saved {
  kind: Kind;
  /** Full REST URL of the resource. */
  url: string;
  name: string;
  location: string;
  /**
   * vm: `{status}`, scheduler: `{state}`, run: `{scaling}` (null = not set), sql: `{activationPolicy}`, fn1: only the
   * fields Pause changes, appengine / aeflex: `{servingStatus}`, gke: `{nodeCount, autoscaling}`,
   * mig: `{instances, autoscaler}`.
   */
  prev: Record<string, unknown>;
}

/** Pause order; Resume goes the other way (databases and VMs first, schedules last). */
const ORDER: Kind[] = ["scheduler", "fn1", "run", "aeflex", "appengine", "gke", "mig", "vm", "sql"];

const RUN_OFF = { scalingMode: "MANUAL", manualInstanceCount: 0 };
const VM_ON = ["RUNNING", "STAGING", "PROVISIONING"];
const INTERNAL = "ALLOW_INTERNAL_ONLY";
const APP_ENGINE = "https://appengine.googleapis.com/v1";
const FUNCTIONS = "https://cloudfunctions.googleapis.com/v1";
const GKE = "https://container.googleapis.com/v1";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function call(gcp: Gcp, method: Method, url: string, body?: unknown): Promise<Json> {
  const res = await gcp(method, url, body);
  if (res.status < 200 || res.status >= 300) throw new GcpError(res.status, ((res.data as Json)?.error?.message as string) ?? "no answer from Google");
  return (res.data ?? {}) as Json;
}

export class GcpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(`${status || "network"}: ${message}`.slice(0, 400));
  }
}

async function pages(gcp: Gcp, url: string): Promise<Json[]> {
  const out: Json[] = [];
  let token = "";
  do {
    const page = await call(gcp, "GET", token ? `${url}${url.includes("?") ? "&" : "?"}pageToken=${encodeURIComponent(token)}` : url);
    out.push(page);
    token = (page.nextPageToken as string) ?? "";
  } while (token);
  return out;
}

const list = async (gcp: Gcp, url: string, field: string): Promise<Json[]> => (await pages(gcp, url)).flatMap((p) => (p[field] as Json[]) ?? []);

/** The VMs of a managed instance group (a POST that only reads). */
async function managedInstances(gcp: Gcp, url: string): Promise<Json[]> {
  const out: Json[] = [];
  let token = "";
  do {
    const page = await call(gcp, "POST", `${url}/listManagedInstances${token ? `?pageToken=${encodeURIComponent(token)}` : ""}`);
    out.push(...((page.managedInstances ?? []) as Json[]));
    token = (page.nextPageToken as string) ?? "";
  } while (token);
  return out;
}

/** `fn` over `items`, a few at a time. */
async function inBatches<T, R>(items: T[], fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += 8) out.push(...(await Promise.all(items.slice(i, i + 8).map(fn))));
  return out;
}

const tail = (path: unknown) => String(path ?? "").split("/").pop()!;

/**
 * Everything Pause would stop, with its current state, plus what it leaves running. Any API error throws: a partial
 * list would report "paused" while something still runs.
 */
export async function scanProject(gcp: Gcp, projectId: string): Promise<{ resources: Saved[]; skipped: string[] }> {
  const services = await list(gcp, `https://serviceusage.googleapis.com/v1/projects/${projectId}/services?filter=state:ENABLED&pageSize=200`, "services");
  // An API that is off in the project has no resources in it, so it is not asked.
  const enabled = new Set(services.map((s) => String(s.config?.name ?? tail(s.name))));
  const resources: Saved[] = [];
  const skipped: string[] = [];

  if (enabled.has("cloudscheduler.googleapis.com")) {
    const base = "https://cloudscheduler.googleapis.com/v1";
    const locations = await list(gcp, `${base}/projects/${projectId}/locations`, "locations");
    const jobs = await inBatches(locations, (l) => list(gcp, `${base}/projects/${projectId}/locations/${l.locationId}/jobs`, "jobs"));
    for (const j of jobs.flat()) {
      if (j.state !== "ENABLED") continue;
      resources.push({ kind: "scheduler", url: `${base}/${j.name}`, name: tail(j.name), location: String(j.name).split("/")[3], prev: { state: j.state } });
    }
  }

  if (enabled.has("run.googleapis.com")) {
    const locations = await list(gcp, `https://run.googleapis.com/v1/projects/${projectId}/locations`, "locations");
    const found = await inBatches(locations, (l) => list(gcp, `https://run.googleapis.com/v2/projects/${projectId}/locations/${l.locationId}/services`, "services"));
    for (const s of found.flat()) {
      if (isRunOff(s.scaling)) continue;
      resources.push({ kind: "run", url: `https://run.googleapis.com/v2/${s.name}`, name: tail(s.name), location: String(s.name).split("/")[3], prev: { scaling: s.scaling ?? null } });
    }
  }

  if (enabled.has("cloudfunctions.googleapis.com")) await scanFunctions(gcp, projectId, resources, skipped);
  if (enabled.has("appengine.googleapis.com")) await scanAppEngine(gcp, projectId, resources);
  /** Instance groups that belong to GKE: they are resized through their node pool only. */
  const gkeGroups = new Set<string>();
  if (enabled.has("container.googleapis.com")) await scanGke(gcp, projectId, resources, skipped, gkeGroups);

  if (enabled.has("compute.googleapis.com")) {
    const base = `https://compute.googleapis.com/compute/v1/projects/${projectId}`;
    await scanGroups(gcp, base, resources, skipped, gkeGroups);
    for (const page of await pages(gcp, `${base}/aggregated/instances`)) {
      for (const [scope, group] of Object.entries((page.items ?? {}) as Record<string, Json>)) {
        for (const vm of (group.instances ?? []) as Json[]) {
          if (!VM_ON.includes(vm.status)) continue;
          // Stopped through its instance group (or GKE node pool); stopped on its own it would be recreated.
          const managed = (vm.metadata?.items as Json[] | undefined)?.some((m) => m.key === "created-by" && String(m.value).includes("instanceGroupManagers"));
          if (managed) continue;
          resources.push({ kind: "vm", url: `${base}/${scope}/instances/${vm.name}`, name: vm.name, location: tail(scope), prev: { status: vm.status } });
        }
      }
    }
  }

  if (enabled.has("sqladmin.googleapis.com")) {
    const base = `https://sqladmin.googleapis.com/v1/projects/${projectId}/instances`;
    for (const db of await list(gcp, base, "items")) {
      if (db.settings?.activationPolicy === "NEVER") continue;
      if (db.instanceType === "READ_REPLICA_INSTANCE") {
        skipped.push(`Cloud SQL ${db.name}: read replica, left running`);
        continue;
      }
      resources.push({ kind: "sql", url: `${base}/${db.name}`, name: db.name, location: String(db.region ?? ""), prev: { activationPolicy: db.settings?.activationPolicy ?? "ALWAYS" } });
    }
  }

  if (enabled.has("redis.googleapis.com")) {
    skipped.push("Memorystore (Redis): Google has no stop for it, only delete (which loses the data), so it keeps running and costing");
  }
  resources.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  return { resources, skipped };
}

/** 1st gen functions cannot be stopped: idle instances and public HTTP calls are switched off. */
async function scanFunctions(gcp: Gcp, projectId: string, resources: Saved[], skipped: string[]) {
  for (const f of await list(gcp, `${FUNCTIONS}/projects/${projectId}/locations/-/functions`, "functions")) {
    const prev: Record<string, unknown> = {};
    if (f.minInstances > 0) prev.minInstances = f.minInstances;
    if (f.httpsTrigger && f.ingressSettings !== INTERNAL) prev.ingressSettings = f.ingressSettings ?? "ALLOW_ALL";
    if (!f.httpsTrigger) skipped.push(`1st gen function ${tail(f.name)}: Google has no stop for it, so its events still run it`);
    if (Object.keys(prev).length) resources.push({ kind: "fn1", url: `${FUNCTIONS}/${f.name}`, name: tail(f.name), location: String(f.name).split("/")[3], prev });
  }
}

async function scanAppEngine(gcp: Gcp, projectId: string, resources: Saved[]) {
  const url = `${APP_ENGINE}/apps/${projectId}`;
  let app: Json;
  try {
    app = await call(gcp, "GET", url);
  } catch (err) {
    if (err instanceof GcpError && err.status === 404) return; // API on, no App Engine app
    throw err;
  }
  const location = String(app.locationId ?? "");
  // Flexible versions run on VMs that disabling the app does not stop.
  for (const service of await list(gcp, `${url}/services`, "services")) {
    for (const v of await list(gcp, `${url}/services/${service.id}/versions`, "versions")) {
      if (!String(v.env ?? "").startsWith("flex") || v.servingStatus !== "SERVING") continue;
      resources.push({ kind: "aeflex", url: `${APP_ENGINE}/${v.name}`, name: `${service.id}/${v.id}`, location, prev: { servingStatus: v.servingStatus } });
    }
  }
  if (app.servingStatus === "SERVING") resources.push({ kind: "appengine", url, name: projectId, location, prev: { servingStatus: app.servingStatus } });
}

/** Same instance group, whichever URL form Google used. */
const groupKey = (url: string) => url.replace("/instanceGroups/", "/instanceGroupManagers/").split("/projects/")[1];

async function scanGke(gcp: Gcp, projectId: string, resources: Saved[], skipped: string[], groups: Set<string>) {
  const { clusters = [] } = await call(gcp, "GET", `${GKE}/projects/${projectId}/locations/-/clusters`);
  for (const c of clusters as Json[]) {
    const pools = (c.nodePools ?? []) as Json[];
    for (const pool of pools) for (const g of (pool.instanceGroupUrls ?? []) as string[]) groups.add(groupKey(g));
    if (c.autopilot?.enabled) {
      skipped.push(`GKE Autopilot cluster ${c.name}: its nodes cannot be set to zero, left running`);
      continue;
    }
    skipped.push(`GKE cluster ${c.name}: nodes are removed, but the cluster's own management fee continues`);
    for (const pool of pools) {
      const config = (pool.config ?? {}) as Json;
      // Removing a node wipes its local SSD, and Pause must not delete data.
      if (config.localSsdCount > 0 || config.ephemeralStorageLocalSsdConfig || config.localNvmeSsdBlockConfig) {
        skipped.push(`GKE node pool ${c.name}/${pool.name}: has local SSD data, left running`);
        continue;
      }
      const sizes = await inBatches((pool.instanceGroupUrls ?? []) as string[], async (g) =>
        Number((await call(gcp, "GET", g.replace("/instanceGroups/", "/instanceGroupManagers/"))).targetSize ?? 0),
      );
      // setSize takes one number per zone.
      const nodeCount = Math.max(0, ...sizes);
      const autoscaling = pool.autoscaling?.enabled ? pool.autoscaling : null;
      if (!nodeCount && !autoscaling) continue;
      resources.push({
        kind: "gke",
        url: `${GKE}/projects/${projectId}/locations/${c.location}/clusters/${c.name}/nodePools/${pool.name}`,
        name: `${c.name}/${pool.name}`,
        location: String(c.location),
        prev: { nodeCount, autoscaling },
      });
    }
  }
}

/** Managed instance groups: their VMs are stopped, not removed, so disks stay. */
async function scanGroups(gcp: Gcp, base: string, resources: Saved[], skipped: string[], gkeGroups: Set<string>) {
  const scoped = async (what: string) =>
    (await pages(gcp, `${base}/aggregated/${what}`)).flatMap((page) =>
      Object.entries((page.items ?? {}) as Record<string, Json>).flatMap(([scope, group]) => ((group[what] ?? []) as Json[]).map((item) => ({ scope, item }))),
    );
  const groups = await scoped("instanceGroupManagers");
  if (!groups.length) return;
  const autoscalers = await scoped("autoscalers");
  for (const { scope, item } of groups) {
    const url = `${base}/${scope}/instanceGroupManagers/${item.name}`;
    // GKE groups are handled by their node pool, App Engine flexible ones by their version.
    if (gkeGroups.has(groupKey(url)) || String(item.name).startsWith("aef-")) continue;
    if (/^gk(e|3)-/.test(item.name)) {
      skipped.push(`Instance group ${item.name}: belongs to GKE, left running`);
      continue;
    }
    const found = autoscalers.find((a) => a.scope === scope && tail(a.item.target) === item.name)?.item;
    const mode = found?.autoscalingPolicy?.mode ?? "ON";
    const autoscaler = found && mode !== "OFF" ? { url: `${base}/${scope}/autoscalers`, name: String(found.name), mode } : null;
    const instances = (await managedInstances(gcp, url)).filter((i) => VM_ON.includes(i.instanceStatus)).map((i) => String(i.instance));
    if (!instances.length && !autoscaler) continue;
    resources.push({ kind: "mig", url, name: String(item.name), location: tail(scope), prev: { instances, autoscaler } });
  }
}

function isRunOff(scaling: Json | null | undefined) {
  // Google omits a zero count in answers.
  return scaling?.scalingMode === "MANUAL" && !scaling.manualInstanceCount;
}

export interface Waits {
  /** Epoch ms after which a still-running operation is reported as not confirmed. */
  deadline: number;
  sleep?: (ms: number) => Promise<unknown>;
}

type Async = "fn1" | "run" | "appengine" | "gke" | "compute" | "sql";

/** Waits for a long-running operation; its error, or running out of time, throws. */
async function finish(gcp: Gcp, kind: Async, resource: string, op: Json, waits: Waits) {
  const sleep = waits.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const next = {
    fn1: `${FUNCTIONS}/${op.name}`,
    run: `https://run.googleapis.com/v2/${op.name}`,
    appengine: `${APP_ENGINE}/${op.name}`,
    gke: String(op.selfLink ?? ""),
    compute: String(op.selfLink ?? ""),
    sql: `${resource.split("/instances/")[0]}/operations/${op.name}`,
  }[kind];
  let cur = op;
  for (;;) {
    const done = kind === "gke" || kind === "compute" || kind === "sql" ? cur.status === "DONE" : cur.done === true;
    const error = cur.error?.message ?? cur.error?.errors?.[0]?.message;
    if (error) throw new Error(String(error).slice(0, 400));
    if (done) return;
    if (Date.now() > waits.deadline) throw new Error("Google accepted the request but has not finished yet. Check again in a few minutes.");
    await sleep(3000);
    cur = await call(gcp, "GET", next);
  }
}

/** Starts one change and waits for it. */
async function change(gcp: Gcp, kind: Async, resource: string, method: Method, url: string, body: unknown, waits: Waits) {
  await finish(gcp, kind, resource, await call(gcp, method, url, body), waits);
}

const patchFields = (gcp: Gcp, kind: Async, url: string, fields: Record<string, unknown>, waits: Waits) =>
  change(gcp, kind, url, "PATCH", `${url}?updateMask=${Object.keys(fields).join(",")}`, fields, waits);

const setAutoscaler = (gcp: Gcp, a: Json, mode: string, waits: Waits) =>
  change(gcp, "compute", a.url, "PATCH", `${a.url}?autoscaler=${a.name}`, { autoscalingPolicy: { mode } }, waits);

export async function pauseOne(gcp: Gcp, r: Saved, waits: Waits): Promise<void> {
  switch (r.kind) {
    case "scheduler":
      await call(gcp, "POST", `${r.url}:pause`, {});
      return;
    case "fn1": {
      const off: Record<string, unknown> = {};
      if ("minInstances" in r.prev) off.minInstances = 0;
      if ("ingressSettings" in r.prev) off.ingressSettings = INTERNAL;
      return patchFields(gcp, "fn1", r.url, off, waits);
    }
    case "run":
      return change(gcp, "run", r.url, "PATCH", `${r.url}?updateMask=scaling`, { scaling: RUN_OFF }, waits);
    case "aeflex":
      return patchFields(gcp, "appengine", r.url, { servingStatus: "STOPPED" }, waits);
    case "appengine":
      return patchFields(gcp, "appengine", r.url, { servingStatus: "USER_DISABLED" }, waits);
    case "gke":
      // The autoscaler goes off first, or it adds nodes back.
      if (r.prev.autoscaling) await change(gcp, "gke", r.url, "POST", `${r.url}:setAutoscaling`, { autoscaling: { enabled: false } }, waits);
      return change(gcp, "gke", r.url, "POST", `${r.url}:setSize`, { nodeCount: 0 }, waits);
    case "mig": {
      if (r.prev.autoscaler) await setAutoscaler(gcp, r.prev.autoscaler as Json, "OFF", waits);
      const instances = r.prev.instances as string[];
      if (instances.length) await change(gcp, "compute", r.url, "POST", `${r.url}/stopInstances`, { instances }, waits);
      return;
    }
    case "vm":
      return change(gcp, "compute", r.url, "POST", `${r.url}/stop`, undefined, waits);
    case "sql":
      return change(gcp, "sql", r.url, "PATCH", r.url, { settings: { activationPolicy: "NEVER" } }, waits);
  }
}

/** Puts one resource back to its saved state. `gone` = it was deleted while paused; there is nothing to restore. */
export async function resumeOne(gcp: Gcp, r: Saved, waits: Waits): Promise<"restored" | "gone"> {
  let now: Json;
  try {
    now = await call(gcp, "GET", r.url);
  } catch (err) {
    if (err instanceof GcpError && err.status === 404) return "gone";
    throw err;
  }
  switch (r.kind) {
    case "scheduler":
      if (now.state !== "ENABLED") await call(gcp, "POST", `${r.url}:resume`, {});
      break;
    case "fn1":
      await patchFields(gcp, "fn1", r.url, r.prev, waits);
      break;
    case "run": {
      const scaling = r.prev.scaling as Json | null;
      // A field left out of the body while named in the mask is cleared: that restores "not set".
      await change(gcp, "run", r.url, "PATCH", `${r.url}?updateMask=scaling`, scaling ? { scaling } : {}, waits);
      break;
    }
    case "aeflex":
    case "appengine":
      if (now.servingStatus !== r.prev.servingStatus) await patchFields(gcp, "appengine", r.url, r.prev, waits);
      break;
    case "gke":
      await change(gcp, "gke", r.url, "POST", `${r.url}:setSize`, { nodeCount: r.prev.nodeCount }, waits);
      if (r.prev.autoscaling) await change(gcp, "gke", r.url, "POST", `${r.url}:setAutoscaling`, { autoscaling: r.prev.autoscaling }, waits);
      break;
    case "mig": {
      const status = new Map((await managedInstances(gcp, r.url)).map((i) => [String(i.instance), String(i.instanceStatus)]));
      const saved = r.prev.instances as string[];
      if (saved.some((i) => status.get(i) === "STOPPING")) throw new Error("VMs are still stopping; try Resume again in a minute.");
      const instances = saved.filter((i) => status.has(i) && !VM_ON.includes(status.get(i)!));
      if (instances.length) await change(gcp, "compute", r.url, "POST", `${r.url}/startInstances`, { instances }, waits);
      const a = r.prev.autoscaler as Json | null;
      if (a) await setAutoscaler(gcp, a, a.mode, waits);
      break;
    }
    case "vm":
      if (VM_ON.includes(now.status)) break;
      if (now.status !== "TERMINATED") throw new Error(`VM is ${now.status}; try Resume again in a minute.`);
      await change(gcp, "compute", r.url, "POST", `${r.url}/start`, undefined, waits);
      break;
    case "sql":
      if (now.settings?.activationPolicy !== r.prev.activationPolicy) {
        await change(gcp, "sql", r.url, "PATCH", r.url, { settings: { activationPolicy: r.prev.activationPolicy } }, waits);
      }
  }
  return "restored";
}

const KIND_NAME: Record<Kind, string> = {
  scheduler: "Scheduler job",
  fn1: "1st gen function",
  run: "Cloud Run service",
  aeflex: "App Engine flexible version",
  appengine: "App Engine app",
  gke: "GKE node pool",
  mig: "Instance group",
  vm: "VM",
  sql: "Cloud SQL",
};

export const label = (r: Saved) => `${KIND_NAME[r.kind]} ${r.name}${r.location ? ` (${r.location})` : ""}`;

/** GKE allows one operation on a cluster at a time, so node pools go one by one. */
async function ofKind(resources: Saved[], kind: Kind, fn: (r: Saved) => Promise<unknown>) {
  const mine = resources.filter((r) => r.kind === kind);
  if (kind !== "gke") await inBatches(mine, fn);
  else for (const r of mine) await fn(r);
}

/** Pauses all, one kind after another; a failure does not stop the rest. */
export async function pauseAll(gcp: Gcp, resources: Saved[], waits: Waits) {
  const failures: string[] = [];
  for (const kind of ORDER) {
    await ofKind(resources, kind, (r) => pauseOne(gcp, r, waits).catch((err: Error) => void failures.push(`${label(r)}: ${err.message}`)));
  }
  return failures;
}

/** Restores all. `left` = what is still not restored and must stay saved, so Resume can be run again. */
export async function resumeAll(gcp: Gcp, resources: Saved[], waits: Waits) {
  const failures: string[] = [];
  const gone: string[] = [];
  const left: Saved[] = [];
  for (const kind of [...ORDER].reverse()) {
    await ofKind(resources, kind, async (r) => {
      try {
        if ((await resumeOne(gcp, r, waits)) === "gone") gone.push(`${label(r)}: no longer exists, nothing to restore`);
      } catch (err) {
        left.push(r);
        failures.push(`${label(r)}: ${(err as Error).message}`);
      }
    });
  }
  return { failures, gone, left };
}

const billingUrl = (projectId: string) => `https://cloudbilling.googleapis.com/v1/projects/${projectId}/billingInfo`;

/** The linked billing account (`billingAccounts/…`), or "" when billing is off. */
export const billingAccount = async (gcp: Gcp, projectId: string): Promise<string> =>
  String((await call(gcp, "GET", billingUrl(projectId))).billingAccountName ?? "");

/** `account` "" unlinks. Throws unless Google reports the wanted result. */
export async function setBillingAccount(gcp: Gcp, projectId: string, account: string) {
  const res = await call(gcp, "PUT", billingUrl(projectId), { billingAccountName: account });
  if (!account && res.billingEnabled) throw new Error("Google still reports billing as enabled.");
  if (account && !res.billingEnabled) throw new Error("The account was linked but billing is not enabled (the billing account may be closed).");
}
