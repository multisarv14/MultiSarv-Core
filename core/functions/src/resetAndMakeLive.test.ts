/**
 * DEV-000233: the real handlers (Make Live, the release trigger, the public reset and its mail trigger) run in process.
 * Stand-ins, in this file only: an in-memory Firestore, the Garage Guru user, a local SMTP server and the GitHub call.
 * Not covered: security rules, indexes, real triggers and real mail delivery.
 */
import assert from "node:assert/strict";
import { createServer, type Server, type Socket } from "node:net";
import { after, test } from "node:test";

process.env.GCLOUD_PROJECT = "demo-dev233";
process.env.PROJECT_KEYS_SECRET = "test-only";

// The GitHub token is read from Secret Manager: the test never signs in to Google.
const { GoogleAuth } = await import("google-auth-library");
GoogleAuth.prototype.getClient = (async () => ({
  request: async () => ({ status: 200, data: { payload: { data: Buffer.from("x".repeat(40)).toString("base64") } } }),
})) as never;

const { db } = await import("./shared.js");
const { getApps, initializeApp } = await import("firebase-admin/app");
const { getAuth } = await import("firebase-admin/auth");
const { getFirestore } = await import("firebase-admin/firestore");

// ── In-memory Firestore (only what these handlers call) ──
type Data = Record<string, any>;
const store = new Map<string, Data>();
let ids = 0;
const isDelete = (v: unknown) => v?.constructor?.name === "DeleteTransform";
function write(path: string, patch: Data, merge: boolean) {
  const next: Data = merge ? { ...store.get(path) } : {};
  for (const [k, v] of Object.entries(patch)) {
    if (isDelete(v)) delete next[k];
    else next[k] = v;
  }
  store.set(path, next);
}
const snap = (path: string) => {
  const d = store.get(path);
  return { id: path.split("/").pop()!, exists: !!d, ref: doc(path), data: () => d && { ...d }, get: (f: string) => d?.[f] };
};
function doc(path: string): any {
  return {
    id: path.split("/").pop()!,
    path,
    get: async () => snap(path),
    set: async (v: Data) => write(path, v, false),
    update: async (v: Data) => write(path, v, true),
    delete: async () => void store.delete(path),
    collection: (name: string) => query(`${path}/${name}`),
  };
}
function query(path: string, filters: [string, string, any][] = []): any {
  const get = async () => {
    const docs = [...store.keys()]
      .filter((k) => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes("/"))
      .map(snap)
      .filter((s) => filters.every(([f, op, v]) => (op === "in" ? v.includes(s.get(f)) : s.get(f) === v)));
    return { docs, size: docs.length, empty: !docs.length };
  };
  return {
    doc: (id?: string) => doc(`${path}/${id ?? `auto${++ids}`}`),
    add: async (v: Data) => {
      const ref = doc(`${path}/auto${++ids}`);
      await ref.set(v);
      return ref;
    },
    where: (f: string, op: string, v: unknown) => query(path, [...filters, [f, op, v]]),
    orderBy: () => query(path, filters),
    limit: () => query(path, filters),
    get,
  };
}
const fake = db as any;
fake.collection = (name: string) => query(name);
fake.runTransaction = async (fn: (tx: any) => unknown) =>
  fn({
    get: (r: any) => r.get(),
    getAll: (...r: any[]) => Promise.all(r.map((x) => x.get())),
    set: (r: any, v: Data) => r.set(v),
    create: (r: any, v: Data) => r.set(v),
    update: (r: any, v: Data) => r.update(v),
  });

const dispatched: string[] = [];
globalThis.fetch = (async (url: unknown) => {
  dispatched.push(String(url));
  return { ok: true, status: 204 };
}) as typeof fetch;

const { ticketMakeLive, onTicketMadeLive } = await import("./ticketRelease.js");
const { onCeoTaskRelease, onCeoTaskTicket, repairDev000233, sweepStuckSarviTickets } = await import("./tickets.js");
const { ggSendReset } = await import("./garageAdmin.js");
const { garageguruResetLink, onGarageguruReset } = await import("./garageguru.js");
const { encryptKey } = await import("./projects.js");

// ── Make Live ──
const MASTER = { uid: "master1", token: { superAdmin: true, master: true, email: "r@multisarv.com" } };
const ticketId = "DEV-000233";
function seed(task: Data, ticket: Data = {}) {
  store.clear();
  dispatched.length = 0;
  write("admins/master1", { name: "Owner", email: "r@multisarv.com", role: "master", active: true, projects: {}, modules: {} }, false);
  write("ceoSettings/claude", { hasKey: true }, false);
  write(`tickets/${ticketId}`, { kind: "dev", status: "approved", ceoTaskId: "task1", projectId: "multisarv", assignedTo: { uid: "ceo-agent", name: "Sarvi" }, ...ticket }, false);
  write("ceoTasks/task1", { projectId: "multisarv", ticketId, ...task }, false);
}
const makeLive = (apk = "none") => ticketMakeLive.run({ auth: MASTER, data: { id: ticketId, apk }, rawRequest: {} } as never) as Promise<{ ok: boolean }>;
const ticket = () => store.get(`tickets/${ticketId}`)!;

test("Make Live on an already released task: Live, nothing deployed, no 'busy' error", async () => {
  seed({ status: "deployed", webPending: false, liveAt: new Date() });
  assert.deepEqual(await makeLive(), { ok: true });
  assert.equal(ticket().status, "live");
  assert.deepEqual(dispatched, []);
});

test("Make Live on a merged, web-pending task starts Web live", async () => {
  seed({ status: "deployed", webPending: true });
  assert.deepEqual(await makeLive(), { ok: true });
  assert.equal(store.get("ceoTasks/task1")!.pending.action, "live");
  assert.equal(dispatched.length, 1);
  assert.equal(ticket().status, "approved");
  assert.equal(ticket().makeLiveRunning, true);
});

test("Make Live while the task is deploying is still refused as busy", async () => {
  seed({ status: "deploying" });
  await assert.rejects(makeLive(), /ceoBusy/);
  assert.equal(ticket().status, "approved");
});

const change = (d: Data) => ({ data: () => d });
/** What the `ceoTasks` triggers see when one task changes. */
const taskChanged = (id: string, before: Data, after: Data) =>
  onCeoTaskRelease.run({ params: { id }, data: { before: change(before), after: change(after) } } as never);

test("Make Live finishes a merged ticket when ANOTHER task carries the shared Web live run", async () => {
  seed({ status: "deployed", webPending: true });
  // The first web-pending task found hosts the run: here it is not the ticket's own task.
  store.delete("ceoTasks/task1");
  write("ceoTasks/task0", { projectId: "multisarv", status: "deployed", webPending: true }, false);
  write("ceoTasks/task1", { projectId: "multisarv", ticketId, status: "deployed", webPending: true }, false);
  await makeLive("none");
  assert.equal(store.get("ceoTasks/task0")!.pending.action, "live");
  // The runner's Web live run records the release on every shipped task.
  const before = { ...store.get("ceoTasks/task1")! };
  const released = { ...before, webPending: false, liveAt: new Date() };
  write("ceoTasks/task1", released, false);
  await taskChanged("task1", before, released);
  assert.equal(ticket().status, "live");
  assert.equal(ticket().makeLiveRunning, false);
  assert.deepEqual(ticket().release, { web: "live", apk: null });
});

test("only the moment of release moves a ticket: older released tasks are left alone", async () => {
  const released = { status: "deployed", ticketId, webPending: false, liveAt: new Date() };
  seed(released);
  await taskChanged("task1", released, { ...released, apkUrl: "https://x/app.apk" });
  assert.equal(ticket().status, "approved");
});

test("a ticket on Hold is not moved by a shared Web live run", async () => {
  const before = { status: "deployed", ticketId, webPending: true };
  const released = { ...before, webPending: false, liveAt: new Date() };
  seed(released, { status: "hold" });
  await taskChanged("task1", before, released);
  assert.equal(ticket().status, "hold");
});

test("the ticket status the deploy report names: web pending stays Approved, otherwise Live", async () => {
  for (const [webPending, status] of [[true, "approved"], [false, "live"]] as const) {
    seed({ status: "deployed", webPending }, { status: "approved" });
    const after = { ...store.get("ceoTasks/task1")!, ticketId };
    const ref = { collection: () => ({ orderBy: () => ({ limit: () => ({ get: async () => ({ docs: [] }) }) }) }) };
    await onCeoTaskTicket.run({ params: { id: "task1" }, data: { before: change({ ...after, status: "deploying" }), after: { data: () => after, ref } } } as never);
    assert.equal(ticket().status, status);
  }
});

// ── DEV-000233 status repair ──
test("repair: DEV-000233 goes Live only when its task shows the website released", async () => {
  seed({ status: "deployed", webPending: true });
  await repairDev000233();
  assert.equal(ticket().status, "approved");
  // Nothing to release ("none") is not a website release.
  seed({ status: "deployed", webPending: false });
  await repairDev000233();
  assert.equal(ticket().status, "approved");
  seed({ status: "deployed", webPending: false, liveAt: new Date() });
  await repairDev000233();
  assert.equal(ticket().status, "live");
  assert.deepEqual(dispatched, []);
});

/** DEV-000233 and its task as read from production on 29 Dec (status fields only). */
function seedAsInProduction() {
  seed(
    { status: "deployed", webPending: false, apkPending: false, pending: null, needsRunner: false, deployedAt: new Date("2026-12-24T17:58:00+05:30"), rulesLiveAt: new Date("2026-12-24T18:01:42+05:30"), liveAt: new Date("2026-12-24T18:01:43+05:30") },
    { release: { web: "live", apk: "none" } },
  );
}

test("production data: Make Live moves DEV-000233 to Live, and the scheduled sweep does it without a press", async () => {
  seedAsInProduction();
  assert.deepEqual(await makeLive(), { ok: true });
  assert.equal(ticket().status, "live");
  seedAsInProduction();
  await sweepStuckSarviTickets.run({} as never);
  assert.equal(ticket().status, "live");
  assert.deepEqual(dispatched, []);
});

test("repair: no other ticket is touched", async () => {
  seed({ status: "deployed", webPending: false, liveAt: new Date() });
  write("tickets/DEV-000999", { ...ticket() }, false);
  await repairDev000233();
  assert.equal(store.get("tickets/DEV-000999")!.status, "approved");
});

test("DEV-000252: the 10-minute sweep moves stuck tickets to Live and closes finished Live ones, old ones too", async () => {
  seed({});
  const add = (id: string, status: string, task: Data | null, extra: Data = {}) => {
    write(`tickets/${id}`, { kind: "dev", status, projectId: "multisarv", ...(task && { ceoTaskId: `task-${id}` }), ...extra }, false);
    if (task) write(`ceoTasks/task-${id}`, { projectId: "multisarv", ticketId: id, ...task }, false);
  };
  store.delete(`tickets/${ticketId}`);
  const out = { status: "deployed", webPending: false, liveAt: new Date() };
  add("stuck", "approved", out);
  add("stuckApk", "approved", { ...out, apkPending: true });
  add("webPending", "approved", { status: "deployed", webPending: true });
  add("oldLive", "live", out);
  add("devLive", "live", null);
  add("liveApk", "live", { ...out, apkPending: true });
  add("liveWorking", "live", { status: "working" });
  add("held", "hold", out);
  await sweepStuckSarviTickets.run({} as never);
  const got = Object.fromEntries(["stuck", "stuckApk", "webPending", "oldLive", "devLive", "liveApk", "liveWorking", "held"].map((id) => [id, store.get(`tickets/${id}`)!.status]));
  // "stuck" is closed by `onTicketMadeLive` once it is Live (not fired by this in-memory store).
  assert.deepEqual(got, { stuck: "live", stuckApk: "approved", webPending: "approved", oldLive: "closed", devLive: "closed", liveApk: "live", liveWorking: "live", held: "hold" });
  assert.deepEqual(dispatched, []);
});

test("a ticket that went Live closes by itself, unless an APK it needs is unbuilt", async () => {
  const run = async (apkChoice: string | undefined, apkPending: boolean) => {
    seed({ status: "deployed", webPending: false, liveAt: new Date(), apkPending }, { status: "live", ...(apkChoice && { apkChoice }) });
    const after = { ...ticket() };
    await onTicketMadeLive.run({ params: { id: ticketId }, data: { before: { data: () => ({ ...after, status: "approved" }) }, after: { data: () => after, ref: db.collection("tickets").doc(ticketId) } } } as never);
    return ticket().status;
  };
  assert.equal(await run("none", true), "closed");
  assert.equal(await run("now", true), "live");
  // DEV-000252: no choice closes too once nothing is left (was "stays Live").
  assert.equal(await run(undefined, false), "closed");
  assert.equal(await run(undefined, true), "live");
});

// ── Panel "send reset" ──
test("panel reset send: a rejected send is logged without secrets and answers INTERNAL", async () => {
  seed({});
  write("projects/garage1", { type: "garage", connected: true }, false);
  write("projectKeys/garage1", { enc: encryptKey(JSON.stringify({ project_id: "multisarv-mobileapps" })) }, false);
  const panel = initializeApp({ projectId: "multisarv-mobileapps" }, "project-garage1-0");
  const auth = getAuth(panel) as any;
  auth.getUser = async () => ({ uid: "owner1", email: `user_${REGISTERED}@garageguru.local` });
  auth.getUserByEmail = ggAuth.getUserByEmail;
  auth.generatePasswordResetLink = ggAuth.generatePasswordResetLink;
  (getFirestore(panel) as any).collection = (getFirestore(app) as any).collection;
  await smtp("reject");
  const log = await captured(() => assert.rejects(ggSendReset.run({ auth: MASTER, data: { projectId: "garage1", uid: "owner1" }, rawRequest: {} } as never), { code: "internal", message: "INTERNAL" }));
  assert.match(log, /garageguru reset: not sent/);
  noSecrets(log);
});

// ── Password reset ──
const PASSWORD = "s3cret-app-password";
const sockets = new Set<Socket>();
const servers: Server[] = [];
const mails: string[] = [];
async function smtp(mode: "ok" | "reject" | "silent") {
  const server = createServer((c) => {
    sockets.add(c);
    c.on("error", () => {});
    if (mode === "silent") return;
    let data = "";
    let inData = false;
    c.write("220 test\r\n");
    c.on("data", (chunk) => {
      data += chunk;
      if (inData) {
        if (!data.endsWith("\r\n.\r\n")) return;
        mails.push(data);
        inData = false;
        data = "";
        return void c.write("250 queued\r\n");
      }
      const line = data.trim().toUpperCase();
      data = "";
      if (line.startsWith("EHLO")) c.write("250-test\r\n250 AUTH PLAIN\r\n");
      else if (line.startsWith("AUTH")) c.write(mode === "reject" ? `535 bad login ${PASSWORD}\r\n` : "235 ok\r\n");
      else if (line === "DATA") {
        inData = true;
        c.write("354 go\r\n");
      } else if (line === "QUIT") c.end("221 bye\r\n");
      else c.write("250 ok\r\n");
    });
  });
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  process.env.SMTP_URL = `smtp://sender:${PASSWORD}@127.0.0.1:${(server.address() as { port: number }).port}`;
}
after(() => {
  sockets.forEach((s) => s.destroy());
  servers.forEach((s) => s.close());
});

const REGISTERED = "9000000001";
const UNKNOWN = "9000000002";
const app = getApps().find((a) => a.name === "gg") ?? initializeApp({ projectId: "multisarv-mobileapps" }, "fb-multisarv-mobileapps-key1-0");
const ggAuth = getAuth(app) as any;
ggAuth.getUserByEmail = async (email: string) => {
  if (email !== `user_${REGISTERED}@garageguru.local`) throw Object.assign(new Error("no user"), { code: "auth/user-not-found" });
  return { uid: "owner1", disabled: false };
};
ggAuth.generatePasswordResetLink = async () => "https://reset.example/?oobCode=LINKSECRET";
(getFirestore(app) as any).collection = () => ({ doc: () => ({ get: async () => ({ data: () => ({ contactEmail: "owner@example.com" }), get: () => undefined }) }) });

const request = (phone: string) => garageguruResetLink.run({ data: { phone }, rawRequest: { headers: { "x-forwarded-for": "203.0.113.7" } } } as never);

test("same reply for a registered and an unknown number; a repeat within 60 s is refused", async () => {
  store.clear();
  assert.deepEqual(await request(REGISTERED), await request(UNKNOWN));
  await assert.rejects(request(REGISTERED), /tooSoon/);
  await assert.rejects(request(UNKNOWN), /tooSoon/);
});

/** Runs the mail trigger for one queued request and returns what it logged. */
async function deliver(digits: string) {
  write("projectKeys/key1", { clientEmail: "a@multisarv-mobileapps.iam.gserviceaccount.com", enc: encryptKey(JSON.stringify({ project_id: "multisarv-mobileapps" })) }, false);
  return captured(() => onGarageguruReset.run({ params: { id: "q1" }, data: { get: () => digits, ref: { delete: async () => {} } } } as never));
}
/** Warnings and errors go to stderr. stdout is left alone: `node --test` reports the results through it. */
async function captured(run: () => unknown) {
  let log = "";
  const real = process.stderr.write;
  process.stderr.write = ((chunk: unknown) => ((log += String(chunk)), true)) as typeof process.stderr.write;
  try {
    await run();
  } finally {
    process.stderr.write = real;
  }
  return log;
}
const noSecrets = (log: string) => {
  // Nor any part of the phone number.
  for (const s of [PASSWORD, "LINKSECRET", "KEYSECRET", "owner@example.com", REGISTERED, REGISTERED.slice(-4), UNKNOWN.slice(-4)]) assert.ok(!log.includes(s), `log must not contain ${s}`);
};

test("mail is sent through SMTP with the new options", async () => {
  await smtp("ok");
  const log = await deliver(REGISTERED);
  assert.equal(mails.length, 1);
  assert.match(mails[0], /owner@example\.com/);
  assert.doesNotMatch(log, /not sent/);
});

test("a rejected send is logged without secrets", async () => {
  await smtp("reject");
  const log = await deliver(REGISTERED);
  assert.match(log, /garageguru reset: not sent/);
  assert.match(log, /EAUTH/);
  // The reason must survive the logger, so the failure can be checked.
  assert.match(log, /"reason":"Invalid login/);
  noSecrets(log);
});

test("an unregistered number: nothing is sent and the log has no number", async () => {
  await smtp("ok");
  const sent = mails.length;
  const log = await deliver(UNKNOWN);
  assert.equal(mails.length, sent);
  assert.match(log, /garageguru reset: not sent/);
  assert.match(log, /"reason":"core\.err\.notRegistered"/);
  noSecrets(log);
});

test("a damaged project key is never quoted, in the app's trigger or in the panel", async () => {
  seed({});
  write("projects/garage2", { type: "garage", connected: true }, false);
  write("projectKeys/garage2", { enc: encryptKey("KEYSECRET not json") }, false);
  const panel = await captured(() => assert.rejects(ggSendReset.run({ auth: MASTER, data: { projectId: "garage2", uid: "owner1" }, rawRequest: {} } as never), { message: "INTERNAL" }));
  assert.match(panel, /invalid JSON/);
  noSecrets(panel);
  store.clear();
  write("projectKeys/key1", { clientEmail: "a@multisarv-mobileapps.iam.gserviceaccount.com", enc: encryptKey("KEYSECRET not json") }, false);
  const app = await captured(() => onGarageguruReset.run({ params: { id: "q1" }, data: { get: () => REGISTERED, ref: { delete: async () => {} } } } as never));
  assert.match(app, /invalid JSON/);
  noSecrets(app);
});

test("a hanging mail server fails and is logged before the 60 s function limit", { timeout: 40_000 }, async () => {
  await smtp("silent");
  const started = Date.now();
  const log = await deliver(REGISTERED);
  // 10 s greeting timeout; nodemailer's own default is 30 s.
  assert.ok(Date.now() - started < 15_000);
  assert.match(log, /garageguru reset: not sent/);
  noSecrets(log);
});
