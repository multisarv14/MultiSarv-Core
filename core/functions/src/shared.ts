import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { setGlobalOptions } from "firebase-functions/v2";
import { HttpsError, onCall, type CallableRequest, type FunctionsErrorCode } from "firebase-functions/v2/https";
import type { SecretParam } from "firebase-functions/params";

import { MASTER_EMAIL } from "./masterCheck.js";

initializeApp();
setGlobalOptions({ region: "asia-south1", maxInstances: 3 });

/**
 * Test mode (`core-test` codebase, `testApi`): CORE_ENV=test → sagle reads / writes `test`
 * database madhe. Live codebase madhe he nehami false — live vartan badalat nahi.
 */
export const TEST = process.env.CORE_ENV === "test";
export const db = TEST ? getFirestore("test") : getFirestore();
export const auth = getAuth();
/** Test madhe Storage uploads `test/` khali — live files la haat nahi. */
export const STORAGE_PREFIX = TEST ? "test/" : "";
/** Test madhe live file (prefix nasleli) kadhich delete nahi. */
export const canDeleteFile = (path: string) => !TEST || path.startsWith("test/");
/** Test madhe baher janari goshta (email / push) — pathavnyaaivaji `test_outbox` madhe nond. */
export async function testOutbox(kind: string, payload: Record<string, unknown>) {
  await db.collection("test_outbox").add({ kind, payload, at: FieldValue.serverTimestamp() });
}
export const now = () => FieldValue.serverTimestamp();
export { FieldValue };

/** master > superAdmin > admin. Master is the only role that sees every project and manages Project Access. */
export type Role = "master" | "superAdmin" | "admin";
/** projectId → menus. Super admin la sagle (`*`). */
export type Access = Record<string, string[]>;

/**
 * Master panel che modules (projects chya baher) → permissions.
 * Module Access page varun super admin deto; super admin la sagle.
 */
export const MODULES: Record<string, readonly string[]> = {
  clientTickets: ["view", "raise", "edit", "assign", "status"],
  devTickets: ["view", "raise", "edit", "assign", "status"],
  // Pahne fakt; integrations / mappings badal fakt super admin (server `requireSuper`).
  projectRegistry: ["view"],
  // Company group: separate View / Edit. Default = none; super admin always has both.
  companyProfile: ["view", "edit"],
  directors: ["view", "edit"],
  // SarvDrive: separate View / Edit, default none, super admin always full.
  drive: ["view", "edit"],
};
export type Modules = Record<string, string[]>;

export interface AdminDoc {
  name: string;
  email: string;
  role: Role;
  /** Settings → Roles madhla role (designation). Access `role` / modules ne tharto. */
  roleId?: string | null;
  active: boolean;
  projects: Access;
  modules?: Modules;
  /**
   * Project Access (set only by Master): ids of the projects this user may see. Applies to every role except Master.
   * Missing = legacy user not migrated yet → treated as "what they could access before" (see `projectAllowed`).
   */
  projectAccess?: string[];
  /** DEV-000231: Sarvi access for this one user, given only by Master (`setSarviAccess`). Master has it without this. */
  sarviAccess?: boolean;
}

/**
 * DEV-000231: the Master role belongs to this one account (Ramshree). No other account can be given it, and a doc that
 * says `role: "master"` with another email counts as super admin only. Same value in `firestore.rules`,
 * `storage.rules`, `src/context/session.tsx` and `mobile/lib/services/session_service.dart`.
 */
export { MASTER_EMAIL };
/** The master panel's own project (Dev tickets about Multisarv Core itself). */
export const CORE_PROJECT_ID = "multisarv";

/** Sarvi's admin doc / uid (same as `CEO_UID` in tickets.ts; kept here so shared.ts has no import cycle). */
export const SARVI_UID = "ceo-agent";

export const isMasterAccount = (a: Pick<AdminDoc, "email"> | null | undefined) => String(a?.email ?? "").toLowerCase() === MASTER_EMAIL;
export const isMaster = (a: AdminDoc | null | undefined) => !!a?.active && a.role === "master" && isMasterAccount(a);
/** May open Sarvi and give it work: Master, or a user Master gave it to. Approving Sarvi's work is Master only. */
export const hasSarvi = (a: AdminDoc | null | undefined) => isMaster(a) || (!!a?.active && a.sarviAccess === true);
/** Super admin level or above (Master counts as super admin everywhere a super admin is allowed). */
export const isSuperRole = (a: AdminDoc | null | undefined) => a?.role === "superAdmin" || a?.role === "master";

/**
 * Project ids a user could reach before Project Access existed: super admin → every project (null = "all"),
 * admin → the projects in Module Access plus Multisarv Core.
 */
export function legacyProjectIds(a: AdminDoc): string[] | null {
  if (a.role !== "admin") return null;
  return [CORE_PROJECT_ID, ...Object.keys(a.projects ?? {}).filter((id) => a.projects[id]?.length)];
}

/**
 * May this user see this project's data? Master: always. Everyone else (super admins and admins too): only the
 * projects in `projectAccess`. A user without the field (not migrated yet) keeps today's access, so a rollout never locks anyone out.
 */
export function projectAllowed(a: AdminDoc | null | undefined, projectId: string): boolean {
  if (!a?.active) return false;
  if (a.role === "master") return true;
  if (Array.isArray(a.projectAccess)) return a.projectAccess.includes(projectId);
  const legacy = legacyProjectIds(a);
  return legacy === null || legacy.includes(projectId);
}

/** The allowed project ids, or null = all (Master / legacy super admin). */
export function allowedProjectIds(a: AdminDoc): string[] | null {
  if (a.role === "master") return null;
  if (Array.isArray(a.projectAccess)) return a.projectAccess;
  return legacyProjectIds(a);
}

/** Message = panel i18n key (`core.err.*`) — panel tyachya bhashet dakhavto. */
export const fail = (code: FunctionsErrorCode, key: string): never => {
  throw new HttpsError(code, `core.err.${key}`);
};

/** No minInstances anywhere: a warm instance adds a minimum monthly bill and blocks non-interactive deploys. */
export const callable = <T>(
  handler: (req: CallableRequest<T>) => Promise<unknown>,
  secrets: SecretParam[] = [],
) => onCall<T>({ invoker: "public", secrets }, handler);

export async function loadAdmin(uid: string): Promise<AdminDoc | null> {
  const snap = await db.collection("admins").doc(uid).get();
  if (!snap.exists) return null;
  const a = snap.data() as AdminDoc;
  // DEV-000231: every server check reads the role from here.
  return a.role === "master" && !isMasterAccount(a) ? { ...a, role: "superAdmin" } : a;
}

export function str(v: unknown, key: string, min: number, max: number): string {
  if (typeof v !== "string" || v.trim().length < min || v.trim().length > max) fail("invalid-argument", key);
  return (v as string).trim();
}

/** Fakt mahit aslele modules ani permissions; "view" shivay baki nahit. */
export function parseModules(v: unknown): Modules {
  const out: Modules = {};
  if (!v || typeof v !== "object") return out;
  for (const [key, perms] of Object.entries(v as Record<string, unknown>)) {
    const allowed = MODULES[key];
    if (!allowed || !Array.isArray(perms)) continue;
    const valid = [...new Set(perms.filter((p): p is string => typeof p === "string" && allowed.includes(p)))];
    if (valid.length && !valid.includes("view")) valid.unshift("view");
    if (valid.length) out[key] = valid;
  }
  return out;
}

export const hasModule = (a: AdminDoc | null, module: string, perm: string) =>
  !!a?.active && (isSuperRole(a) || !!a.modules?.[module]?.includes(perm));

/** Custom claims for a role: Master is also a super admin (`superAdmin`), so every super-admin check keeps working. */
export const claimsFor = (r: Role) => ({ superAdmin: r !== "admin", master: r === "master" });

/** Active super admin or Master (claim and doc both). */
export async function requireSuper(req: CallableRequest<unknown>) {
  const uid = req.auth?.uid;
  if (!uid) fail("unauthenticated", "signIn");
  const me = await loadAdmin(uid!);
  if (req.auth?.token.superAdmin !== true || !isSuperRole(me) || !me!.active) fail("permission-denied", "superOnly");
  // Sarvi is an AI agent, never an admin manager (even if its doc was left as super admin).
  if (uid === SARVI_UID) fail("permission-denied", "sarviNoSuper");
  return { uid: uid!, me: me! };
}

/** Active Master only (claim and doc both). */
export async function requireMaster(req: CallableRequest<unknown>) {
  const uid = req.auth?.uid;
  if (!uid) fail("unauthenticated", "signIn");
  const me = await loadAdmin(uid!);
  if (req.auth?.token.master !== true || me?.role !== "master" || !me.active) fail("permission-denied", "masterOnly");
  return { uid: uid!, me: me! };
}

/** DEV-000231: a user with Sarvi access (`hasSarvi`), whatever the role. */
export async function requireSarvi(req: CallableRequest<unknown>) {
  const uid = req.auth?.uid;
  if (!uid) fail("unauthenticated", "signIn");
  const me = await loadAdmin(uid!);
  if (uid === SARVI_UID || !hasSarvi(me)) fail("permission-denied", "sarviNoAccess");
  return { uid: uid!, me: me! };
}

/** Super admin who may also work in this project (Master: any project). */
export async function requireSuperForProject(req: CallableRequest<unknown>, projectId: string | null | undefined) {
  const by = await requireSuper(req);
  if (!projectId || !projectAllowed(by.me, projectId)) fail("permission-denied", "projectDenied");
  return by;
}

/** DEV-000252: the app is called WaitAsk. Display only — ids, repo names and stored data keep "pause-ask". */
export const brandName = (name: string) => name.replace(/pause[\s-]?ask/gi, "WaitAsk");

/** Kon kay badalla — Users → Activity. */
export function audit(by: { uid: string; me: AdminDoc }, action: string, target: { uid: string; email?: string }, extra: object = {}) {
  return db.collection("auditLogs").add({
    action,
    by: by.uid,
    byEmail: by.me.email,
    target: target.uid,
    targetEmail: target.email ?? null,
    ...extra,
    at: now(),
  });
}
