/**
 * Garage Guru admin panel (`garage` template, panel `/g/:projectId`). Sagla data ithun — Admin SDK ne
 * project chya Firebase (`multisarv-mobileapps`, `(default)` DB) madhun. Panel thet Firestore vachat nahi:
 * Garage Guru che rules garage-nihay ahet, ani login (Auth) che badal Admin SDK shivay hot nahit.
 *
 * Access = core Module Access madhla tya project cha menu (`dashboard` / `garages` / `users`);
 * super admin la sagle. Pratyek badal Users → Activity madhe (`audit`).
 * Schema: Garage Guru repo `FIRESTORE_SCHEMA.md` (admin, garages, jobCards …, sagle `garageId` ne).
 */
import { createHash } from "node:crypto";

import type { Auth } from "firebase-admin/auth";
import { getFirestore, Timestamp, type Firestore } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { HttpsError, type CallableRequest } from "firebase-functions/v2/https";

import { mailResetLink } from "./garageguru.js";
import { SMTP_URL } from "./mail.js";
import { getProject, KEYS_SECRET, projectAuth } from "./projects.js";
import { safeError, smtpSecrets } from "./resetLog.js";
import { audit, callable, fail, isSuperRole, loadAdmin, projectAllowed, str, type AdminDoc } from "./shared.js";

type Menu = "dashboard" | "garages" | "users";

const LIST_MAX = 5000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** India — "aaj" / "ha mahina" IST pramane. */
const IST_MS = 330 * 60_000;

interface Ctx {
  by: { uid: string; me: AdminDoc };
  projectId: string;
  fs: Firestore;
  auth: Auth;
}

/** Project garage template cha, jodlela, ani ya admin la to menu aahe — mag tya project che Admin SDK. */
async function access(req: CallableRequest<{ projectId?: unknown }>, menu: Menu): Promise<Ctx> {
  const uid = req.auth?.uid;
  if (!uid) fail("unauthenticated", "signIn");
  const project = await getProject(req.data?.projectId);
  if (!project || project.template !== "garage") fail("not-found", "unknownProject");
  if (!project!.connected) fail("failed-precondition", "projectNotConnected");
  const me = await loadAdmin(uid!);
  if (!me?.active) fail("permission-denied", "disabled");
  // Project Access applies to super admins too (Master: every project).
  if (!projectAllowed(me, project!.id)) fail("permission-denied", "noProjectAccess");
  const menus = isSuperRole(me) ? ["*"] : (me!.projects?.[project!.id] ?? []);
  if (!menus.includes("*") && !menus.includes(menu)) fail("permission-denied", "noProjectAccess");
  const pAuth = await projectAuth(project!);
  const fs = project!.databaseId ? getFirestore(pAuth.app, project!.databaseId) : getFirestore(pAuth.app);
  return { by: { uid: uid!, me: me! }, projectId: project!.id, fs, auth: pAuth };
}

// ── Helpers ──────────────────────────────────────────────────────────

type Raw = FirebaseFirestore.DocumentData;
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const amount = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);
/** Timestamp / millis → millis (panel la JSON madhe). */
const ms = (v: unknown): number | null =>
  v instanceof Timestamp ? v.toMillis() : typeof v === "number" ? v : typeof (v as { toMillis?: unknown })?.toMillis === "function" ? (v as Timestamp).toMillis() : null;
const digitsOf = (v: unknown) => String(v ?? "").replace(/\D/g, "").slice(-10);
const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

/** IST madhla aajcha ani mahinyacha survaticha kshan (UTC millis). */
function istStarts() {
  const nowIst = new Date(Date.now() + IST_MS);
  const day = Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate()) - IST_MS;
  const month = Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), 1) - IST_MS;
  return { day, month };
}

const count = async (q: FirebaseFirestore.Query) => (await q.count().get()).data().count;

/** Estimate = bill nahi; baki job cards che `totalAmount`. */
const billed = (docs: FirebaseFirestore.QueryDocumentSnapshot[]) =>
  docs.reduce((s, d) => (d.get("status") === "ESTIMATE" ? s : s + amount(d.get("totalAmount"))), 0);

interface GarageRow {
  id: string;
  clientId: string;
  name: string;
  ownerUid: string;
  ownerName: string;
  phone: string;
  contactEmail: string;
  city: string;
  state: string;
  gstNumber: string;
  setupCompleted: boolean;
  active: boolean;
  createdAt: number | null;
}

const garageRow = (id: string, g: Raw): GarageRow => ({
  id,
  clientId: text(g.clientId),
  name: text(g.name) || id,
  ownerUid: text(g.ownerUid),
  ownerName: text(g.ownerName),
  phone: text(g.phone),
  contactEmail: text(g.contactEmail),
  city: text(g.city),
  state: text(g.state),
  gstNumber: text(g.gstNumber),
  setupCompleted: g.setupCompleted === true,
  active: g.active !== false,
  createdAt: ms(g.createdAt),
});

interface UserRow {
  uid: string;
  name: string;
  phone: string;
  login: string;
  role: string;
  garageId: string;
  active: boolean;
  lastLoginAt: number | null;
  createdAt: number | null;
}

const userRow = (uid: string, a: Raw): UserRow => ({
  uid,
  name: text(a.name),
  phone: text(a.phone),
  login: text(a.email),
  role: text(a.role) || "User",
  garageId: text(a.garageId),
  active: a.active !== false,
  lastLoginAt: ms(a.lastLoginAt),
  createdAt: ms(a.createdAt),
});

/** Garage che naav — users list madhe. */
async function garageNames(fs: Firestore) {
  const snap = await fs.collection("garages").select("name", "clientId").limit(LIST_MAX).get();
  return new Map(snap.docs.map((d) => [d.id, { name: text(d.get("name")) || d.id, clientId: text(d.get("clientId")) }]));
}

// ── Dashboard ────────────────────────────────────────────────────────

export const ggOverview = callable<{ projectId?: string }>(
  async (req) => {
    const { fs } = await access(req, "dashboard");
    const { day, month } = istStarts();
    const garages = fs.collection("garages");
    const jobs = fs.collection("jobCards");
    const [total, inactive, setupDone, newToday, newMonth, users, jobsToday, monthJobs, latest] = await Promise.all([
      count(garages),
      count(garages.where("active", "==", false)),
      count(garages.where("setupCompleted", "==", true)),
      count(garages.where("createdAt", ">=", Timestamp.fromMillis(day))),
      count(garages.where("createdAt", ">=", Timestamp.fromMillis(month))),
      count(fs.collection("admin")),
      count(jobs.where("creationTime", ">=", day)),
      jobs.where("creationTime", ">=", month).select("status", "totalAmount").limit(50_000).get(),
      garages.orderBy("createdAt", "desc").limit(10).get(),
    ]);
    return {
      garages: total,
      active: total - inactive,
      inactive,
      setupDone,
      newToday,
      newMonth,
      users,
      jobsToday,
      jobsMonth: monthJobs.size,
      billedMonth: billed(monthJobs.docs),
      latest: latest.docs.map((d) => garageRow(d.id, d.data())),
    };
  },
  [KEYS_SECRET],
);

// ── Garages ──────────────────────────────────────────────────────────

export const ggGarages = callable<{ projectId?: string }>(
  async (req) => {
    const { fs } = await access(req, "garages");
    const [garages, admins] = await Promise.all([
      fs.collection("garages").limit(LIST_MAX).get(),
      fs.collection("admin").select("garageId", "lastLoginAt").limit(LIST_MAX * 4).get(),
    ]);
    // Garage madhla sagalyat navin login ani team size.
    const seen = new Map<string, { last: number | null; users: number }>();
    for (const a of admins.docs) {
      const g = text(a.get("garageId"));
      if (!g) continue;
      const cur = seen.get(g) ?? { last: null, users: 0 };
      const at = ms(a.get("lastLoginAt"));
      seen.set(g, { last: at && (!cur.last || at > cur.last) ? at : cur.last, users: cur.users + 1 });
    }
    return garages.docs
      .map((d) => ({ ...garageRow(d.id, d.data()), lastLoginAt: seen.get(d.id)?.last ?? null, users: seen.get(d.id)?.users ?? 0 }))
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  },
  [KEYS_SECRET],
);

const garageId = (v: unknown) => {
  const id = str(v, "ggBadGarage", 1, 120);
  if (id.includes("/")) fail("invalid-argument", "ggBadGarage");
  return id;
};

export const ggGarage = callable<{ projectId?: string; garageId?: string }>(
  async (req) => {
    const { fs } = await access(req, "garages");
    const id = garageId(req.data.garageId);
    const snap = await fs.collection("garages").doc(id).get();
    if (!snap.exists) fail("not-found", "ggBadGarage");
    const { month } = istStarts();
    const [team, jobs, customers, alerts] = await Promise.all([
      fs.collection("admin").where("garageId", "==", id).limit(500).get(),
      fs.collection("jobCards").where("garageId", "==", id).select("status", "totalAmount", "creationTime").limit(50_000).get(),
      count(fs.collection("customers").where("garageId", "==", id)),
      count(fs.collection("serviceAlerts").where("garageId", "==", id)),
    ]);
    const thisMonth = jobs.docs.filter((d) => amount(d.get("creationTime")) >= month);
    const g = snap.data()!;
    return {
      garage: {
        ...garageRow(id, g),
        address: text(g.address),
        country: text(g.country),
        gstApplicable: g.gstApplicable === true,
        invoicePrefix: text(g.invoicePrefix),
        currency: text(g.currency) || "INR",
      },
      users: team.docs.map((d) => userRow(d.id, d.data())).sort((a, b) => (a.role === "Owner" ? -1 : b.role === "Owner" ? 1 : a.name.localeCompare(b.name))),
      stats: {
        jobs: jobs.size,
        jobsMonth: thisMonth.length,
        open: jobs.docs.filter((d) => d.get("status") === "OPEN").length,
        billed: billed(jobs.docs),
        billedMonth: billed(thisMonth),
        customers,
        alerts,
      },
    };
  },
  [KEYS_SECRET],
);

/**
 * Garage band / chalu. Band: tya garage che sagle chalu users login karu shakat nahit (Auth disabled,
 * `garageDisabled` khun). Chalu: fakt garage band kartana band zalele parat — owner ne adhich band
 * kelela team user band ch rahto.
 */
export const ggSetGarageActive = callable<{ projectId?: string; garageId?: string; active?: boolean }>(
  async (req) => {
    const { fs, auth, by } = await access(req, "garages");
    const id = garageId(req.data.garageId);
    const active = req.data.active === true;
    const ref = fs.collection("garages").doc(id);
    const snap = await ref.get();
    if (!snap.exists) fail("not-found", "ggBadGarage");

    const team = await fs.collection("admin").where("garageId", "==", id).limit(500).get();
    let changed = 0;
    for (const u of team.docs) {
      const touch = active ? u.get("garageDisabled") === true : u.get("active") !== false;
      if (!touch) continue;
      await auth.updateUser(u.id, { disabled: !active }).catch((e: { code?: string }) => {
        if (e.code !== "auth/user-not-found") throw e;
      });
      await u.ref.set(active ? { active: true, garageDisabled: false } : { active: false, garageDisabled: true }, { merge: true });
      changed++;
    }
    await ref.set({ active, updatedAt: Timestamp.now() }, { merge: true });
    await audit(by, active ? "ggGarageActivate" : "ggGarageDeactivate", { uid: id, email: text(snap.get("name")) }, { users: changed });
    return { ok: true, users: changed };
  },
  [KEYS_SECRET],
);

/** Reset mail jaycha email — garage (ani owner) cha `contactEmail`. */
export const ggSetContactEmail = callable<{ projectId?: string; garageId?: string; email?: string }>(
  async (req) => {
    const { fs, by } = await access(req, "users");
    const id = garageId(req.data.garageId);
    const email = str(req.data.email, "badEmail", 5, 120).toLowerCase();
    if (!EMAIL.test(email)) fail("invalid-argument", "badEmail");
    const ref = fs.collection("garages").doc(id);
    const snap = await ref.get();
    if (!snap.exists) fail("not-found", "ggBadGarage");
    await ref.set({ contactEmail: email, updatedAt: Timestamp.now() }, { merge: true });
    // Reset adhi owner cha `admin.contactEmail` vachto — tohi same.
    const owners = await fs.collection("admin").where("garageId", "==", id).where("role", "==", "Owner").get();
    await Promise.all(owners.docs.map((d) => d.ref.set({ contactEmail: email }, { merge: true })));
    await audit(by, "ggContactEmail", { uid: id, email: text(snap.get("name")) }, { contactEmail: email });
    return { ok: true };
  },
  [KEYS_SECRET],
);

// ── Users ────────────────────────────────────────────────────────────

export const ggUsers = callable<{ projectId?: string }>(
  async (req) => {
    const { fs } = await access(req, "users");
    const [admins, names] = await Promise.all([fs.collection("admin").limit(LIST_MAX * 4).get(), garageNames(fs)]);
    return admins.docs
      .map((d) => {
        const u = userRow(d.id, d.data());
        return { ...u, garageName: names.get(u.garageId)?.name ?? "", clientId: names.get(u.garageId)?.clientId ?? "" };
      })
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  },
  [KEYS_SECRET],
);

/** Mobile number (kinva login email) — konacha, konte garage, chalu ka, reset mail kuthe jail. */
export const ggFindLogin = callable<{ projectId?: string; login?: string }>(
  async (req) => {
    const { fs, auth } = await access(req, "users");
    const raw = str(req.data.login, "ggBadLogin", 3, 120);
    const loginEmail = raw.includes("@") ? raw.toLowerCase() : `user_${digitsOf(raw)}@garageguru.local`;
    if (!raw.includes("@") && digitsOf(raw).length !== 10) fail("invalid-argument", "ggBadLogin");
    const user = await auth.getUserByEmail(loginEmail).catch(() => null);
    if (!user) return { found: false };
    const a = (await fs.collection("admin").doc(user.uid).get()).data() ?? {};
    const gid = text(a.garageId);
    const g = gid ? ((await fs.collection("garages").doc(gid).get()).data() ?? {}) : {};
    return {
      found: true,
      user: { ...userRow(user.uid, a), login: loginEmail, name: text(a.name) || user.displayName || "" },
      authDisabled: user.disabled,
      garage: gid ? { id: gid, name: text(g.name) || gid, clientId: text(g.clientId), active: g.active !== false } : null,
      resetEmail: text(a.contactEmail) || text(g.contactEmail) || (loginEmail.endsWith("@garageguru.local") ? "" : loginEmail),
    };
  },
  [KEYS_SECRET],
);

export const ggSendReset = callable<{ projectId?: string; uid?: string }>(
  async (req) => {
    // DEV-000233: a damaged project key throws a JSON error that quotes the key — never let that reach the log.
    const { fs, auth, by } = await access(req, "users").catch((e: unknown) => {
      if (!(e instanceof SyntaxError)) throw e;
      logger.error("garageguru reset: not sent", safeError(e));
      throw new HttpsError("internal", "INTERNAL");
    });
    const uid = str(req.data.uid, "ggBadUser", 1, 128);
    const user = await auth.getUser(uid).catch(() => null);
    if (!user?.email) fail("not-found", "notRegistered");
    const phone = digitsOf((await fs.collection("admin").doc(uid).get()).get("phone"));
    const label = user!.email!.endsWith("@garageguru.local") ? `mobile number ${digitsOf(user!.email)}` : user!.email!;
    // DEV-000233: a failed send from the panel is logged like the app's (`onGarageguruReset`), never as the raw error.
    const sent = await mailResetLink(auth.app, user!.email!, label).catch((e: unknown) => {
      const details = { uid, by: by.uid, ...safeError(e, smtpSecrets(SMTP_URL.value())) };
      if (e instanceof HttpsError) {
        logger.warn("garageguru reset: not sent", details);
        throw e;
      }
      logger.error("garageguru reset: not sent", details);
      throw new HttpsError("internal", "INTERNAL");
    });
    await audit(by, "ggResetLink", { uid, email: user!.email! }, { phone, sentTo: sent.email });
    return { email: sent.email };
  },
  [KEYS_SECRET, SMTP_URL],
);

/** Ekach user band / chalu (Auth + `admin.active`). Team user cha registry pan — number parat vaparta yeto. */
export const ggSetUserActive = callable<{ projectId?: string; uid?: string; active?: boolean }>(
  async (req) => {
    const { fs, auth, by } = await access(req, "users");
    const uid = str(req.data.uid, "ggBadUser", 1, 128);
    const active = req.data.active === true;
    const ref = fs.collection("admin").doc(uid);
    const snap = await ref.get();
    if (!snap.exists) fail("not-found", "ggBadUser");
    await auth.updateUser(uid, { disabled: !active }).catch((e: { code?: string }) => {
      if (e.code !== "auth/user-not-found") throw e;
    });
    await ref.set({ active, garageDisabled: false }, { merge: true });
    const digits = digitsOf(snap.get("phone"));
    if (digits.length === 10 && snap.get("role") !== "Owner") {
      const reg = fs.collection("registry").doc(sha256(`user:${digits}`));
      if ((await reg.get()).exists) await reg.set({ active }, { merge: true });
    }
    await audit(by, active ? "ggUserActivate" : "ggUserDeactivate", { uid, email: text(snap.get("email")) }, { garageId: text(snap.get("garageId")) });
    return { ok: true };
  },
  [KEYS_SECRET],
);
