/**
 * Test mode backend — `core-test` codebase cha entry (live `core` codebase he file vaparat nahi).
 *
 * - CORE_ENV=test → `shared.ts` cha `db` = Firestore `test` database. Pratyek callable la `testApi`
 *   madhun chalavto (`{ fn, data }`), mhanun 100+ functions punha deploy karayla nakot.
 * - Super admin (token claim) ani "Developer" role che users. Dummy data reset fakt super admin. Live / dusrya projects la badal karnare functions (`LIVE_ONLY`)
 *   test madhe band; push / email `test_outbox` madhe jatat.
 * - Dummy data (`testSeed`): live madhun fakt paya (admins, roles, projects, settings) VACHTO,
 *   baki data banavat. Live madhe kahich lihit nahi.
 */
import "./testFlag.js";

import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https";
import { onDocumentCreated } from "firebase-functions/v2/firestore";

// `testFlag.js` aadhi load zala — mhanun ithe `db` = test database.
import * as coreModule from "./index.js";
import { claimsFor, db, FieldValue, TEST } from "./shared.js";
import { seedDummy, type RunAs } from "./testSeed.js";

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
  "ceoDiscuss",
  "ceoKnow",
  "ceoLesson",
  "ceoNewProject",
  "ceoRemoveClaudeKey",
  "ceoRepos",
  "ceoSetClaudeKey",
  "githubTokenSet",
  // Registry secrets (Secret Manager) live sobat share.
  "regConnect",
  "regDisconnect",
  "regGithubWebhookSecret",
  // Real Google Cloud resources and billing.
  "cloudCostStatus",
  "cloudPause",
  "cloudResume",
  "cloudBillingDisable",
  "cloudBillingEnable",
]);

type Callable = { run: (req: CallableRequest<unknown>) => Promise<unknown>; __endpoint?: { callableTrigger?: unknown } };

const isSuper = (req: CallableRequest<unknown>) => req.auth?.token.superAdmin === true;

/** Role che naav "Developer" (Settings → Roles) asnara active Core User — live madhun vachto. */
const DEV_ROLE = /develop/i;
async function isDeveloper(uid: string) {
  const live = getFirestore();
  const me = (await live.doc(`admins/${uid}`).get()).data();
  if (!me || me.active === false || typeof me.roleId !== "string" || !me.roleId) return false;
  const role = (await live.doc(`roles/${me.roleId}`).get()).data();
  return DEV_ROLE.test(String(role?.name ?? ""));
}

const test = db as Firestore;

async function wipeTest(keep: Set<string> = new Set()) {
  if (test.databaseId !== "test") throw new Error("refusing to wipe a non-test database");
  for (const c of await test.listCollections()) if (!keep.has(c.id) && c.id !== "_test") await test.recursiveDelete(c);
}

/** Dummy data banavtana: callable `uid` mhanun (tyacha profile test database madhun). */
const runAs: RunAs = async (fn, uid, data) => {
  const target = core[fn] as Callable | undefined;
  if (!target?.__endpoint?.callableTrigger || typeof target.run !== "function") throw new Error(`no callable ${fn}`);
  const me = (await test.doc(`admins/${uid}`).get()).data();
  const req = { auth: { uid, token: { uid, ...(me ? claimsFor(me.role) : { superAdmin: false, master: false }) } }, data, rawRequest: {}, acceptsStreaming: false };
  return target.run(req as unknown as CallableRequest<unknown>);
};

async function seed(uid: string) {
  const meta = test.doc("_test/meta");
  await meta.set({ status: "seeding", startedAt: FieldValue.serverTimestamp(), by: uid }, { merge: true });
  try {
    return await seedDummy(uid, runAs);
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
    lastSeedAt: iso(m.get("lastSeedAt")),
    lastSeed: m.get("lastSeed") ?? null,
    error: m.get("error") ?? null,
    hasProfile: me.exists,
    outbox: outbox.docs.map((d) => ({ id: d.id, kind: d.get("kind"), payload: d.get("payload"), at: iso(d.get("at")) })),
  };
}

const OWN: Record<string, (req: CallableRequest<{ fn: string; data?: Record<string, unknown> }>) => Promise<unknown>> = {
  testStatus: (req) => status(req.auth!.uid),
  /** Test database punha: live cha paya (admins, roles, projects, settings) + dummy data. */
  testSeed: (req) => seed(req.auth!.uid),
  /** Test data saaf — admins / roles / projects / settings thevto (panel chalu rahava). */
  testClear: async (req) => {
    await wipeTest(new Set(["admins", "roles", "projects", "settings", "company"]));
    await test.doc("_test/meta").set({ status: "cleared", clearedAt: FieldValue.serverTimestamp(), by: req.auth!.uid }, { merge: true });
    return { ok: true };
  },
};

/** Test mode cha ekach callable: `{ fn: "finInvoices", data: {...} }`. */
export const testApi = onCall<{ fn?: string; data?: Record<string, unknown> }>(
  { invoker: "public", timeoutSeconds: 540, memory: "1GiB", maxInstances: 3 },
  async (req) => {
    if (!req.auth) throw new HttpsError("unauthenticated", "core.err.signIn");
    const fn = String(req.data?.fn ?? "");
    // Test mode: super admin ani Developer. Dummy data reset / clear fakt super admin.
    const sup = isSuper(req);
    if (!sup && !(await isDeveloper(req.auth.uid))) throw new HttpsError("permission-denied", "core.err.testSuperOnly");
    if (!sup && (fn === "testSeed" || fn === "testClear")) throw new HttpsError("permission-denied", "core.err.testSuperOnly");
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
