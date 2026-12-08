/**
 * Test mode backend — `core-test` codebase cha entry (live `core` codebase he file vaparat nahi).
 *
 * - CORE_ENV=test → `shared.ts` cha `db` = Firestore `test` database. Pratyek callable la `testApi`
 *   madhun chalavto (`{ fn, data }`), mhanun 100+ functions punha deploy karayla nakot.
 * - Fakt super admin (token claim). Live / dusrya projects la badal karnare functions (`LIVE_ONLY`)
 *   test madhe band; push / email `test_outbox` madhe jatat.
 * - Sync: live `(default)` fakt VACHTO → `test` madhe lihito. Ulti disha kuthech nahi.
 */
import "./testFlag.js";

import { getFirestore, type DocumentReference, type Firestore } from "firebase-admin/firestore";
import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https";
import { onDocumentCreated } from "firebase-functions/v2/firestore";

// `testFlag.js` aadhi load zala — mhanun ithe `db` = test database.
import * as coreModule from "./index.js";
import { db, FieldValue, TEST } from "./shared.js";

const core = coreModule as unknown as Record<string, unknown>;

if (!TEST || (db as Firestore).databaseId !== "test") throw new Error("testEnv: test database not selected");

/** Live data / Auth / dusre projects / secrets badalnare — test madhe kadhich nahi. */
export const LIVE_ONLY = new Set([
  // Firebase Auth live ani sarvansathi ekach ahe.
  "createAdmin",
  "updateAdmin",
  "adminResetPassword",
  "deleteAdmin",
  // Dusrya projects che panels / keys (NOAI, SocietySarv, Garage Guru …).
  "getProjectToken",
  "connectProject",
  "garageguruResetLink",
  "ggOverview",
  "ggGarages",
  "ggGarage",
  "ggSetGarageActive",
  "ggSetContactEmail",
  "ggUsers",
  "ggFindLogin",
  "ggSendReset",
  "ggSetUserActive",
  // CEO agent: GitHub / Claude key.
  "ceoAction",
  "ceoAddProject",
  "ceoCommand",
  "ceoLesson",
  "ceoNewProject",
  "ceoRemoveClaudeKey",
  "ceoRepos",
  "ceoSetClaudeKey",
  // Registry secrets (Secret Manager) live sobat share.
  "regConnect",
  "regDisconnect",
  "regGithubWebhookSecret",
]);

type Callable = { run: (req: CallableRequest<unknown>) => Promise<unknown>; __endpoint?: { callableTrigger?: unknown } };

const isSuper = (req: CallableRequest<unknown>) => req.auth?.token.superAdmin === true;

// ── Live → test copy ─────────────────────────────────────────────────

/** Fakt vachnyasathi — ya handle var kadhich write / delete nahi. */
const live = (): Firestore => getFirestore();
const test = db as Firestore;
/** Copy karat nahi: test che swatahche. */
const SKIP = new Set(["test_outbox", "_test"]);

function clean(path: string, data: Record<string, unknown>) {
  const out = { ...data };
  // Push tokens: test madhun kharya phones la kahich jau naye.
  if (path.startsWith("admins/")) {
    delete out.pushDevices;
    delete out.pushTokens;
  }
  // Chalu sync / call test madhe punha suru hou naye.
  if (path.startsWith("reg_syncRuns/") && (out.status === "queued" || out.status === "running")) out.status = "cancelled";
  if (path.startsWith("calls/") && ["ringing", "connected", "calling"].includes(String(out.status))) out.status = "ended";
  return out;
}

async function wipeTest(keep: Set<string> = new Set()) {
  if (test.databaseId !== "test") throw new Error("refusing to wipe a non-test database");
  for (const c of await test.listCollections()) if (!keep.has(c.id) && c.id !== "_test") await test.recursiveDelete(c);
}

/** Ek collection (ani tyachya subcollections) copy — query ekda, subcollections 20-20 parallel. */
async function copyCollection(col: FirebaseFirestore.CollectionReference, writer: ReturnType<Firestore["bulkWriter"]>, stats: { docs: number }): Promise<void> {
  const snap = await col.get();
  for (const d of snap.docs) {
    writer.set(test.doc(d.ref.path), clean(d.ref.path, d.data()));
    stats.docs++;
  }
  // listDocuments → parent doc nasla tari tyachya subcollections milatat.
  const refs: DocumentReference[] = await col.listDocuments();
  for (let i = 0; i < refs.length; i += 20) {
    const subs = await Promise.all(refs.slice(i, i + 20).map((r) => r.listCollections()));
    for (const list of subs) for (const sub of list) await copyCollection(sub, writer, stats);
  }
}

async function syncFromLive(uid: string, collections: string[] | null) {
  const meta = test.doc("_test/meta");
  await meta.set({ status: "syncing", startedAt: FieldValue.serverTimestamp(), by: uid }, { merge: true });
  const started = Date.now();
  try {
    const src = (await live().listCollections()).filter((c) => !SKIP.has(c.id) && (!collections || collections.includes(c.id)));
    // Junya test data var ch lihaycha nahi — aadhi tya collections rikamya.
    for (const c of src) await test.recursiveDelete(test.collection(c.id));
    const writer = test.bulkWriter();
    const stats = { docs: 0 };
    for (const c of src) await copyCollection(c, writer, stats);
    await writer.close();
    const res = { docs: stats.docs, collections: src.map((c) => c.id), seconds: Math.round((Date.now() - started) / 1000) };
    await meta.set({ status: "ready", lastSyncAt: FieldValue.serverTimestamp(), lastSync: res, error: null }, { merge: true });
    return res;
  } catch (err) {
    await meta.set({ status: "failed", error: String((err as Error).message ?? err).slice(0, 500) }, { merge: true });
    throw err;
  }
}

async function status(uid: string) {
  const [m, me, outbox] = await Promise.all([test.doc("_test/meta").get(), test.doc(`admins/${uid}`).get(), test.collection("test_outbox").orderBy("at", "desc").limit(20).get()]);
  const iso = (v: unknown) => (v && typeof v === "object" && "toDate" in v ? (v as { toDate(): Date }).toDate().toISOString() : null);
  return {
    status: (m.get("status") as string) ?? "empty",
    lastSyncAt: iso(m.get("lastSyncAt")),
    lastSync: m.get("lastSync") ?? null,
    error: m.get("error") ?? null,
    hasProfile: me.exists,
    outbox: outbox.docs.map((d) => ({ id: d.id, kind: d.get("kind"), payload: d.get("payload"), at: iso(d.get("at")) })),
  };
}

const OWN: Record<string, (req: CallableRequest<{ fn: string; data?: Record<string, unknown> }>) => Promise<unknown>> = {
  testStatus: (req) => status(req.auth!.uid),
  testSyncFromLive: (req) => {
    const cols = req.data.data?.collections;
    return syncFromLive(req.auth!.uid, Array.isArray(cols) && cols.length ? cols.map(String) : null);
  },
  /** Test data saaf — admins / roles / projects / settings thevto (panel chalu rahava). */
  testClear: async (req) => {
    await wipeTest(new Set(["admins", "roles", "projects", "settings", "company"]));
    await test.doc("_test/meta").set({ status: "cleared", clearedAt: FieldValue.serverTimestamp(), by: req.auth!.uid }, { merge: true });
    return { ok: true };
  },
};

/** Test mode cha ekach callable: `{ fn: "finInvoices", data: {...} }`. */
export const testApi = onCall<{ fn?: string; data?: Record<string, unknown> }>(
  { invoker: "public", timeoutSeconds: 540, memory: "1GiB", maxInstances: 5 },
  async (req) => {
    if (!req.auth) throw new HttpsError("unauthenticated", "core.err.signIn");
    if (!isSuper(req)) throw new HttpsError("permission-denied", "core.err.testSuperOnly");
    const fn = String(req.data?.fn ?? "");
    if (LIVE_ONLY.has(fn)) throw new HttpsError("failed-precondition", "core.err.liveOnly");
    if (OWN[fn]) return OWN[fn](req as CallableRequest<{ fn: string; data?: Record<string, unknown> }>);
    const target = core[fn] as Callable | undefined;
    if (!target?.__endpoint?.callableTrigger || typeof target.run !== "function") throw new HttpsError("not-found", "core.err.testNoFn");
    return target.run({ ...req, data: req.data?.data ?? {} } as CallableRequest<unknown>);
  },
);

/** Registry sync (test database var queue zalela run). */
export const testRegSyncRun = onDocumentCreated(
  { document: "reg_syncRuns/{id}", database: "test", region: "asia-south1", timeoutSeconds: 540, memory: "512MiB" },
  (event) => (core.onRegSyncRun as { run: (e: unknown) => Promise<unknown> }).run(event),
);
