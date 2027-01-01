/**
 * Multisarv core — sagle admins ithe, ani tyancha project / menu access.
 *
 * Panel email + password ne core madhe login karto. Project ughadla ki
 * `getProjectToken` tya project cha custom token deto (claims: admin, menus),
 * panel tyane project madhe silent login karto — phone OTP nahi.
 */
import { getFirestore } from "firebase-admin/firestore";
import { type CallableRequest } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";

import { newPasswordProblem, setPasswordTargetProblem, signOutAfterSet } from "./adminPassword.js";
import { parseRoleId } from "./roles.js";
import { getProject, listProjects, MULTISARV_ID, panelUid, PROJECT_SECRETS, projectAuth, type CoreProject } from "./projects.js";
import {
  auth,
  callable as baseCallable,
  db,
  fail,
  FieldValue,
  loadAdmin,
  now,
  parseModules,
  requireSuper,
  requireMaster,
  audit,
  str,
  claimsFor,
  isSuperRole,
  projectAllowed,
  allowedProjectIds,
  isMaster,
  isMasterAccount,
  MASTER_EMAIL,
  SARVI_UID,
  type Access,
  type AdminDoc,
  type Role,
} from "./shared.js";

export * from "./projectAdmin.js";
export * from "./projectChat.js";
export * from "./tickets.js";
export { onCeoEventTicketChat } from "./ticketChat.js";
export * from "./roles.js";
export * from "./notices.js";
export * from "./chat.js";
export * from "./sarviChat.js";
export * from "./push.js";
export * from "./ownerNotify.js";
export * from "./calls.js";
export * from "./garageguru.js";
export * from "./garageAdmin.js";
export * from "./ceo.js";
export * from "./ceoDiscuss.js";
export * from "./sarviTodos.js";
export * from "./sarviTopics.js";
export * from "./sarviDocs.js";
export * from "./deployQueue.js";
export * from "./ticketRelease.js";
export * from "./ceoKey.js";
export * from "./githubToken.js";
export * from "./corporate.js";
export * from "./drive.js";

/** Admin / project callables — project keys (custom token, revoke) lagtat. */
const callable = <T>(handler: (req: CallableRequest<T>) => Promise<unknown>) => baseCallable<T>(handler, PROJECT_SECRETS);


// ── Validation ───────────────────────────────────────────────────────

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const role = (v: unknown): Role => (v === "master" ? "master" : v === "superAdmin" ? "superAdmin" : "admin");

/** Active Masters — the last one can never be removed or demoted. */
async function otherActiveMasters(exceptUid: string): Promise<number> {
  const snap = await db.collection("admins").where("role", "==", "master").where("active", "==", true).get();
  return snap.docs.filter((d) => d.id !== exceptUid && isMaster(d.data() as AdminDoc)).length;
}

/** The Master role can be given to one account only (`MASTER_EMAIL`), whoever asks. */
function guardMasterRole(target: { email?: string }, nextRole?: Role) {
  if (nextRole === "master" && !isMasterAccount({ email: target.email ?? "" })) fail("permission-denied", "masterFixed");
}

/**
 * Only a Master may touch the Master role: give it, remove it, or edit / reset / delete a Master account. The same for
 * an account with Sarvi access, else a super admin could reset its password and use that access.
 */
function guardMaster(by: { me: AdminDoc }, target: AdminDoc | null, nextRole?: Role) {
  if (by.me.role === "master") return;
  if (target?.role === "master" || target?.sarviAccess === true || nextRole === "master") fail("permission-denied", "masterOnly");
}

/** Project ids Project Access may hold: connected-or-not core projects, Multisarv Core and every Sarvi (CEO) project key. */
async function knownProjectIds(): Promise<Set<string>> {
  const ids = new Set<string>([MULTISARV_ID, ...(await listProjects()).map((p) => p.id)]);
  for (const d of (await db.collection("ceoProjects").get()).docs) ids.add(String(d.get("ticketProjectId") || d.id));
  return ids;
}

/** Fakt mahit aslele projects ani tyache menus — baki sagla gal. */
async function parseAccess(v: unknown): Promise<Access> {
  const out: Access = {};
  if (!v || typeof v !== "object") return out;
  const projects = await listProjects();
  for (const [id, menus] of Object.entries(v as Record<string, unknown>)) {
    const p = projects.find((x) => x.id === id);
    if (!p || !Array.isArray(menus)) continue;
    const valid = [...new Set(menus.filter((m): m is string => typeof m === "string" && p.menus.includes(m)))];
    if (valid.length) out[id] = valid;
  }
  return out;
}

/** Keep the per-project menus only for the ticked projects (unticking a project removes its menus). */
const pruneMenus = (menus: Access, ticked: string[]): Access =>
  Object.fromEntries(Object.entries(menus).filter(([id]) => ticked.includes(id)));

const menusOf = (a: AdminDoc | null, projectId: string): string[] | null => {
  if (!a?.active) return null;
  // Project Access applies to everyone except Master (super admins and admins included).
  if (!projectAllowed(a, projectId)) return null;
  if (isSuperRole(a)) return ["*"];
  return a.projects?.[projectId]?.length ? a.projects[projectId] : null;
};

const same = (a: string[] | null, b: string[] | null) =>
  (a ?? []).slice().sort().join() === (b ?? []).slice().sort().join();

/**
 * Access badalla → tya project madhla session revoke (max 1 taas juna token
 * chalto, mag panel navin token gheto) ani admin alerts sathi `panelMenus` taja.
 */
async function syncProject(project: CoreProject, uid: string, menus: string[] | null) {
  const target = panelUid(uid);
  try {
    const pAuth = await projectAuth(project);
    await pAuth.revokeRefreshTokens(target).catch((e: { code?: string }) => {
      if (e.code !== "auth/user-not-found") throw e;
    });
    // `users/{uid}` (admin alerts) fakt NOAI structure madhe. SocietySarv sarkhya project cha
    // `(default)` DB dusrya app cha asu shakto — tithe kahich lihu naye.
    if (project.template !== "marketplace") return;
    const ref = getFirestore(pAuth.app).collection("users").doc(target);
    if ((await ref.get()).exists) {
      await ref.set(
        menus
          ? { panelMenus: menus, availableRoles: FieldValue.arrayUnion("admin") }
          : { panelMenus: [], availableRoles: FieldValue.arrayRemove("admin"), fcmTokens: [] },
        { merge: true },
      );
    }
  } catch (err) {
    // Ekhada project down asla tari baki access badal thambu naye.
    logger.warn("syncProject failed", { project: project.id, uid, err });
  }
}

async function syncAll(uid: string, before: AdminDoc | null, after: AdminDoc | null) {
  const projects = (await listProjects()).filter((p) => p.connected);
  await Promise.all(
    projects.map((p) => {
      const a = menusOf(before, p.id);
      const b = menusOf(after, p.id);
      return same(a, b) ? null : syncProject(p, uid, b);
    }),
  );
}


// ── Project login ────────────────────────────────────────────────────

/** Project madhe silent login sathi custom token (access asel tarach). */
export const getProjectToken = baseCallable<{ projectId?: string }>(async (req) => {
  const uid = req.auth?.uid;
  if (!uid) fail("unauthenticated", "signIn");
  const project = await getProject(req.data.projectId);
  if (!project) fail("not-found", "unknownProject");
  if (!project!.connected) fail("failed-precondition", "projectNotConnected");

  const me = await loadAdmin(uid!);
  if (!me) fail("permission-denied", "noProfile");
  if (!me!.active) fail("permission-denied", "disabled");
  // Structure badalli tar juna structure che menus (je ata nahit) token madhe jat nahit.
  const menus = menusOf(me, project!.id)?.filter((m) => m === "*" || project!.menus.includes(m));
  if (!menus?.length) fail("permission-denied", "noProjectAccess");

  const token = await (await projectAuth(project!)).createCustomToken(panelUid(uid!), {
    admin: true,
    panel: true,
    menus,
    adminName: me!.name,
    adminEmail: me!.email,
  });
  await db.collection("admins").doc(uid!).set({ lastSeenAt: now() }, { merge: true });
  return { token, menus };
}, PROJECT_SECRETS);

/** Heartbeat — the open panel calls this every minute so Users shows who is really online (lastSeenAt). */
export const adminHeartbeat = baseCallable<Record<string, never>>(async (req) => {
  const uid = req.auth?.uid;
  if (!uid) fail("unauthenticated", "signIn");
  const me = await loadAdmin(uid!);
  if (!me?.active) fail("permission-denied", "disabled");
  await db.collection("admins").doc(uid!).set({ lastSeenAt: now() }, { merge: true });
  return { ok: true };
});

// ── Admins (fakt super admin) ────────────────────────────────────────

export const createAdmin = callable<{
  name?: string;
  email?: string;
  password?: string;
  role?: string;
  roleId?: string | null;
  projects?: unknown;
  modules?: unknown;
}>(
  async (req) => {
    const by = await requireSuper(req);
    const name = str(req.data.name, "badName", 2, 60);
    const email = str(req.data.email, "badEmail", 5, 120).toLowerCase();
    if (!EMAIL.test(email)) fail("invalid-argument", "badEmail");
    const password = str(req.data.password, "weakPassword", 8, 128);
    const doc: AdminDoc = {
      name,
      email,
      role: role(req.data.role),
      roleId: await parseRoleId(req.data.roleId),
      active: true,
      projects: await parseAccess(req.data.projects),
      modules: parseModules(req.data.modules),
      // Project Access starts empty: only Master assigns projects (Settings > Users & Access > Project Access).
      projectAccess: [],
    };
    guardMaster(by, null, doc.role);
    guardMasterRole(doc, doc.role);

    const user = await auth.createUser({ email, password, displayName: name }).catch((e: { code?: string }) => {
      if (e.code === "auth/email-already-exists") fail("already-exists", "emailExists");
      if (e.code === "auth/invalid-password") fail("invalid-argument", "weakPassword");
      throw e;
    });
    await auth.setCustomUserClaims(user.uid, claimsFor(doc.role));
    await db.collection("admins").doc(user.uid).set({ ...doc, createdAt: now(), createdBy: by.uid, updatedAt: now() });
    await audit(by, "create", { uid: user.uid, email }, { role: doc.role, projects: doc.projects });
    if (doc.role === "master") await audit(by, "roleChange", { uid: user.uid, email }, { from: null, to: "master" });
    return { uid: user.uid };
  },
);

export const updateAdmin = callable<{
  uid?: string;
  name?: string;
  role?: string;
  roleId?: string | null;
  active?: boolean;
  projects?: unknown;
  modules?: unknown;
}>(
  async (req) => {
    const by = await requireSuper(req);
    const uid = str(req.data.uid, "badUid", 1, 128);
    const before = await loadAdmin(uid);
    if (!before) fail("not-found", "adminNotFound");

    guardMaster(by, before, req.data.role !== undefined ? role(req.data.role) : undefined);
    guardMasterRole(before!, req.data.role !== undefined ? role(req.data.role) : undefined);
    // Sarvi is an AI agent: never super admin / Master.
    if (uid === SARVI_UID && req.data.role !== undefined && role(req.data.role) !== "admin") fail("failed-precondition", "sarviNoSuper");
    const patch: Partial<AdminDoc> = {};
    if (req.data.name !== undefined) patch.name = str(req.data.name, "badName", 2, 60);
    if (req.data.role !== undefined) patch.role = role(req.data.role);
    if (req.data.roleId !== undefined) patch.roleId = await parseRoleId(req.data.roleId);
    if (typeof req.data.active === "boolean") patch.active = req.data.active;
    if (req.data.projects !== undefined) {
      patch.projects = await parseAccess(req.data.projects);
      // One source of truth: menus only exist for projects that are ticked in Project Access (when it is set).
      if (Array.isArray(before!.projectAccess)) patch.projects = pruneMenus(patch.projects, before!.projectAccess);
    }
    if (req.data.modules !== undefined) patch.modules = parseModules(req.data.modules);

    // Swatahla chukun lock-out hou naye.
    if (uid === by.uid && ((patch.role && !isSuperRole({ role: patch.role } as AdminDoc)) || patch.active === false)) {
      fail("failed-precondition", "cannotLockSelf");
    }
    // The last active Master can be neither demoted nor disabled.
    if (before!.role === "master" && before!.active && (patch.role && patch.role !== "master" || patch.active === false) && (await otherActiveMasters(uid)) === 0) {
      fail("failed-precondition", "lastMaster");
    }

    const after: AdminDoc = { ...before!, ...patch };
    await db.collection("admins").doc(uid).set({ ...patch, updatedAt: now() }, { merge: true });

    if (patch.role && patch.role !== before!.role) {
      await auth.setCustomUserClaims(uid, claimsFor(patch.role));
      // Old tokens still carry the old claims for up to an hour — end them so a demoted Master loses access now.
      await auth.revokeRefreshTokens(uid);
    }
    if (patch.name && patch.name !== before!.name) await auth.updateUser(uid, { displayName: patch.name });
    if (patch.active !== undefined && patch.active !== before!.active) {
      await auth.updateUser(uid, { disabled: !patch.active });
      if (!patch.active) await auth.revokeRefreshTokens(uid);
    }

    await syncAll(uid, before, after);
    await audit(by, "update", { uid, email: before!.email }, { changes: patch });
    if (patch.role && patch.role !== before!.role) {
      await audit(by, "roleChange", { uid, email: before!.email }, { from: before!.role, to: patch.role });
    }
    return { ok: true };
  },
);

/**
 * Super admin → kontyahi Core User (admin / super admin) sathi password reset link.
 * Link panel la parat deto (copy / share); email panel Firebase Auth ne pathavto.
 */
export const adminResetPassword = callable<{ uid?: string }>(async (req) => {
  const by = await requireSuper(req);
  const uid = str(req.data.uid, "badUid", 1, 128);
  const target = await loadAdmin(uid);
  if (!target) fail("not-found", "adminNotFound");
  guardMaster(by, target);
  const user = await auth.getUser(uid).catch(() => null);
  if (!user?.email) fail("not-found", "adminNotFound");
  if (user!.disabled) fail("failed-precondition", "resetDisabledUser");
  // Reset nantar panel cha login page (authorized domain asel tar); nahitar Firebase cha default.
  const link = await auth
    .generatePasswordResetLink(user!.email!, { url: "https://core.multisarv.com/login" })
    .catch(() => auth.generatePasswordResetLink(user!.email!));
  await audit(by, "passwordReset", { uid, email: user!.email });
  return { email: user!.email, link };
});

/**
 * Master only: set a new password for a Core user (Settings → Users → key button → "Set password").
 * The password goes straight to Firebase Auth. It is never logged, stored in Firestore, put in the audit log or returned.
 * Other users are signed out of every device afterwards, so only the new password works.
 */
export const adminSetPassword = callable<{ uid?: string; password?: string }>(async (req) => {
  const by = await requireMaster(req);
  const uid = str(req.data.uid, "badUid", 1, 128);
  const password = req.data.password;
  const bad = newPasswordProblem(password);
  if (bad) fail("invalid-argument", bad);
  const target = await loadAdmin(uid);
  const user = target ? await auth.getUser(uid).catch(() => null) : null;
  const problem = setPasswordTargetProblem(uid, { exists: !!target && !!user, email: user?.email, disabled: user?.disabled });
  if (problem) fail(problem === "adminNotFound" ? "not-found" : "failed-precondition", problem);

  await auth.updateUser(uid, { password: password as string }).catch((e: { code?: string }) => {
    // Only the code goes on: the error object can carry the request.
    if (e.code === "auth/invalid-password") fail("invalid-argument", "weakPassword");
    logger.error("adminSetPassword: Auth update failed", { uid, code: e.code ?? "unknown" });
    fail("internal", "passwordSetFailed");
  });
  const signedOut = signOutAfterSet(by.uid, uid);
  if (signedOut) await auth.revokeRefreshTokens(uid);
  await audit(by, "passwordSet", { uid, email: user!.email }, { signedOut });
  return { ok: true, email: user!.email, signedOut };
});

export const deleteAdmin = callable<{ uid?: string }>(async (req) => {
  const by = await requireSuper(req);
  const uid = str(req.data.uid, "badUid", 1, 128);
  if (uid === by.uid) fail("failed-precondition", "cannotLockSelf");
  const before = await loadAdmin(uid);
  if (!before) fail("not-found", "adminNotFound");
  guardMaster(by, before);
  if (before!.role === "master" && before!.active && (await otherActiveMasters(uid)) === 0) fail("failed-precondition", "lastMaster");

  await syncAll(uid, before, null);
  const projects = (await listProjects()).filter((p) => p.connected);
  await Promise.all(projects.map((p) => projectAuth(p).then((a) => a.deleteUser(panelUid(uid))).catch(() => {})));
  await auth.deleteUser(uid).catch(() => {});
  await db.collection("admins").doc(uid).delete();
  await audit(by, "delete", { uid, email: before!.email });
  return { ok: true };
});

// ── Project Access (Master only) ─────────────────────────────────────

/** The projects a user can reach right now (what the Project Access tab shows as ticked). */
async function effectiveProjectIds(a: AdminDoc): Promise<string[]> {
  if (Array.isArray(a.projectAccess)) return a.projectAccess;
  return allowedProjectIds(a) ?? [...(await knownProjectIds())];
}

/** Project Access tab: every project that can be assigned (core projects, Multisarv Core, Sarvi projects), with names. */
export const projectAccessOptions = callable(async (req) => {
  await requireMaster(req);
  const out = new Map<string, string>([[MULTISARV_ID, "MultiSarv Core"]]);
  for (const p of await listProjects()) out.set(p.id, p.name);
  for (const d of (await db.collection("ceoProjects").get()).docs) {
    const key = String(d.get("ticketProjectId") || d.id);
    if (!out.has(key)) out.set(key, String(d.get("name") ?? key));
  }
  return [...out].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
});

/**
 * Settings > Users & Access > Project Access: Master picks a user and the projects that user may see.
 * Applies to every role except Master. Every change is written to `auditLogs` (who, whom, before / after, when).
 */
export const setProjectAccess = callable<{ uid?: string; projects?: unknown }>(async (req) => {
  const by = await requireMaster(req);
  const uid = str(req.data.uid, "badUid", 1, 128);
  const before = await loadAdmin(uid);
  if (!before) fail("not-found", "adminNotFound");
  if (before!.role === "master") fail("failed-precondition", "masterAllProjects");
  if (!Array.isArray(req.data.projects)) fail("invalid-argument", "badProjects");
  const known = await knownProjectIds();
  const next = [...new Set((req.data.projects as unknown[]).filter((p): p is string => typeof p === "string"))];
  if (next.some((p) => !known.has(p))) fail("invalid-argument", "badProjects");

  const prev = await effectiveProjectIds(before!);
  // Unticked projects lose their menus too, so the menu table can never disagree with the ticks.
  const projects = pruneMenus(before!.projects ?? {}, next);
  const after: AdminDoc = { ...before!, projectAccess: next, projects };
  await db.collection("admins").doc(uid).set({ projectAccess: next, projects, updatedAt: now() }, { merge: true });
  // Project sessions of the projects that were added / removed are refreshed (same as a Module Access change).
  await syncAll(uid, before, after);
  await audit(by, "projectAccessUpdate", { uid, email: before!.email }, {
    before: prev,
    after: next,
    added: next.filter((p) => !prev.includes(p)),
    removed: prev.filter((p) => !next.includes(p)),
  });
  return { ok: true };
});

/**
 * DEV-000231: Sarvi access for one user (Settings > Users & Access > Project Access). Only Master gives or takes it.
 * It lets the user open Sarvi and give it work in their projects; approving Sarvi's work stays Master only.
 */
export const setSarviAccess = callable<{ uid?: string; allow?: boolean }>(async (req) => {
  const by = await requireMaster(req);
  const uid = str(req.data.uid, "badUid", 1, 128);
  if (typeof req.data.allow !== "boolean") fail("invalid-argument", "badProjects");
  const before = await loadAdmin(uid);
  if (!before || uid === SARVI_UID) fail("not-found", "adminNotFound");
  const allow = req.data.allow === true;
  await db.collection("admins").doc(uid).set({ sarviAccess: allow, updatedAt: now() }, { merge: true });
  await audit(by, "sarviGrant", { uid, email: before!.email }, { before: before!.sarviAccess === true, after: allow });
  return { ok: true };
});

/**
 * Master-only data fix (dry run by default — nothing is written until `dryRun: false`):
 *  1. Sarvi (`admins/ceo-agent`) becomes a plain admin (no super-admin rights, cannot manage admins). Its Project Access
 *     list is kept; if it has none yet it gets what it could reach before (so no ticket flow stops), Master then trims it.
 *  2. Every user's per-project menus are cut down to the ticked projects (the menu table then matches the ticks).
 * Returns exactly which records would change.
 */
export const alignAccess = callable<{ dryRun?: boolean }>(async (req) => {
  const by = await requireMaster(req);
  const dryRun = req.data?.dryRun !== false;
  const known = [...(await knownProjectIds())];
  const changes: { uid: string; email: string; what: string[] }[] = [];
  for (const d of (await db.collection("admins").get()).docs) {
    const a = d.data() as AdminDoc;
    if (a.role === "master") continue;
    const patch: Partial<AdminDoc> = {};
    const what: string[] = [];
    if (d.id === SARVI_UID && a.role !== "admin") {
      patch.role = "admin";
      what.push(`role ${a.role} → admin`);
    }
    const ticked = Array.isArray(a.projectAccess) ? a.projectAccess : (allowedProjectIds(a) ?? known);
    if (!Array.isArray(a.projectAccess) && d.id === SARVI_UID) {
      patch.projectAccess = ticked;
      what.push(`projectAccess set to ${ticked.length} project(s)`);
    }
    const pruned = pruneMenus(a.projects ?? {}, ticked);
    const dropped = Object.keys(a.projects ?? {}).filter((id) => !(id in pruned));
    if (dropped.length) {
      patch.projects = pruned;
      what.push(`menus removed for unticked: ${dropped.join(", ")}`);
    }
    if (!what.length) continue;
    changes.push({ uid: d.id, email: a.email, what });
    if (dryRun) continue;
    await db.collection("admins").doc(d.id).set({ ...patch, updatedAt: now() }, { merge: true });
    if (patch.role) {
      await auth.setCustomUserClaims(d.id, claimsFor(patch.role)).catch(() => {}); // Sarvi has no Auth user
      await audit(by, "roleChange", { uid: d.id, email: a.email }, { from: a.role, to: patch.role, reason: "alignAccess" });
    }
    await audit(by, "update", { uid: d.id, email: a.email }, { changes: patch, reason: "alignAccess" });
    await syncAll(d.id, a, { ...a, ...patch });
  }
  return { dryRun, changes };
});

/**
 * "View as user" (read-only, Master only): what this user would see — projects, menus and ticket counts per project —
 * worked out by the same rules the server uses (`projectAllowed`, `menusOf`). Nothing is changed and no session is opened.
 */
export const previewAccess = callable<{ uid?: string }>(async (req) => {
  await requireMaster(req);
  const uid = str(req.data.uid, "badUid", 1, 128);
  const a = await loadAdmin(uid);
  if (!a) fail("not-found", "adminNotFound");
  const options = new Map<string, string>([[MULTISARV_ID, "MultiSarv Core"]]);
  for (const p of await listProjects()) options.set(p.id, p.name);
  for (const d of (await db.collection("ceoProjects").get()).docs) {
    const key = String(d.get("ticketProjectId") || d.id);
    if (!options.has(key)) options.set(key, String(d.get("name") ?? key));
  }
  const allowed = allowedProjectIds(a!);
  const ids = allowed === null ? [...options.keys()] : allowed.filter((id) => options.has(id));
  const count = async (kind: string, projectId: string) =>
    (await db.collection("tickets").where("kind", "==", kind).where("projectId", "==", projectId).count().get()).data().count;
  const projects = await Promise.all(
    ids.map(async (id) => ({
      id,
      name: options.get(id) ?? id,
      menus: menusOf(a!, id) ?? [],
      clientTickets: await count("client", id),
      devTickets: await count("dev", id),
    })),
  );
  return {
    uid,
    name: a!.name,
    email: a!.email,
    role: a!.role,
    active: a!.active,
    modules: a!.modules ?? {},
    allProjects: allowed === null,
    projects,
    hiddenProjects: [...options].filter(([id]) => !ids.includes(id)).map(([id, name]) => ({ id, name })),
  };
});

/**
 * One-time rollout (dry run by default — nothing is written until `dryRun: false`):
 *  1. gives the Master role to MASTER_EMAIL (only while no Master exists, or when a Master calls it);
 *  2. pre-fills `projectAccess` for every user that has none yet, with what they can reach today
 *     (super admin → every project, admin → Multisarv Core + their Module Access projects), so nobody is locked out.
 * Master then removes what they should not have. Safe to run again: users that already have `projectAccess` are skipped.
 */
export const rolloutMaster = callable<{ dryRun?: boolean }>(async (req) => {
  const by = await requireSuper(req);
  const dryRun = req.data?.dryRun !== false;
  const masters = (await db.collection("admins").where("role", "==", "master").limit(5).get()).docs;
  if (masters.some((d) => isMaster(d.data() as AdminDoc)) && by.me.role !== "master") fail("permission-denied", "masterOnly");

  const email = MASTER_EMAIL;
  const target = (await db.collection("admins").where("email", "==", email).limit(1).get()).docs[0];
  if (!target) fail("not-found", "adminNotFound");
  const giveMaster = target!.get("role") !== "master";

  const known = [...(await knownProjectIds())];
  const prefill: { uid: string; email: string; role: string; projectAccess: string[] }[] = [];
  for (const d of (await db.collection("admins").get()).docs) {
    const a = d.data() as AdminDoc;
    if (Array.isArray(a.projectAccess) || d.id === target!.id) continue;
    const projectAccess = a.role === "master" ? [] : (allowedProjectIds(a) ?? known);
    prefill.push({ uid: d.id, email: a.email, role: a.role, projectAccess });
  }
  if (dryRun) return { dryRun: true, master: { uid: target!.id, email, change: giveMaster }, prefill };

  if (giveMaster) {
    await db.collection("admins").doc(target!.id).set({ role: "master", active: true, projectAccess: [], updatedAt: now() }, { merge: true });
    await auth.setCustomUserClaims(target!.id, claimsFor("master"));
    await audit(by, "roleChange", { uid: target!.id, email }, { from: target!.get("role"), to: "master", reason: "rollout" });
  }
  for (const p of prefill) {
    await db.collection("admins").doc(p.uid).set({ projectAccess: p.projectAccess, updatedAt: now() }, { merge: true });
    await audit(by, "projectAccessUpdate", { uid: p.uid, email: p.email }, { before: null, after: p.projectAccess, reason: "rollout prefill" });
  }
  return { dryRun: false, master: { uid: target!.id, email, change: giveMaster }, prefill };
});
export * from "./finance.js";
export * from "./registry.js";
export * from "./activityMail.js";
