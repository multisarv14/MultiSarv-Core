import {
  onIdTokenChanged,
  sendPasswordResetEmail,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signOut,
  type User as FbUser,
} from "firebase/auth";
import { doc, getDoc, onSnapshot } from "firebase/firestore";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

import type { MenuKey } from "@/components/layout/nav";
import { CORE } from "@/config/projects";
import { getLang } from "@/i18n";
import { setTestMode, TEST_MODE } from "@/lib/env";
import { callCore, core, services } from "@/lib/firebase";

import { getProjects, resetProjects, startProjects, useProjects } from "./projects";

/** master > superAdmin > admin. Master is the only role that sees every project and manages Project Access. */
export type AdminRole = "master" | "superAdmin" | "admin";

/** Master modules (projects chya baher) — core `shared.ts` MODULES sobat same. */
export type ModuleKey = "clientTickets" | "devTickets" | "projectRegistry" | "companyProfile" | "directors" | "drive";
export type ModulePerm = "view" | "raise" | "edit" | "assign" | "status";
export const MODULE_PERMS: ModulePerm[] = ["view", "raise", "edit", "assign", "status"];
export const MODULE_KEYS: ModuleKey[] = ["clientTickets", "devTickets", "projectRegistry", "drive", "companyProfile", "directors"];
/** Pratyek module chya permissions (server `MODULES` sobat same). */
export const PERMS_OF: Record<ModuleKey, ModulePerm[]> = {
  clientTickets: MODULE_PERMS,
  devTickets: MODULE_PERMS,
  projectRegistry: ["view"],
  // Company group: separate View and Edit (default none; super admin always full).
  companyProfile: ["view", "edit"],
  directors: ["view", "edit"],
  drive: ["view", "edit"],
};

/** Core `admins/{uid}` — kontya project madhe konte menus. */
export interface AdminProfile {
  uid: string;
  name: string;
  email: string;
  role: AdminRole;
  /** Settings → Roles madhla role (`roles/{id}`). */
  roleId: string | null;
  active: boolean;
  projects: Record<string, MenuKey[]>;
  modules: Partial<Record<ModuleKey, ModulePerm[]>>;
  /** Project Access (set by Master). null = not migrated yet → keeps what the user could reach before. */
  projectAccess: string[] | null;
  /** DEV-000231: Sarvi access given by Master to this user (Master has it without this). */
  sarviAccess: boolean;
  createdAt?: Date | null;
  lastSeenAt?: Date | null;
}

export type Session =
  | { status: "unconfigured" }
  | { status: "loading" }
  | { status: "signedOut" }
  | { status: "noProfile"; user: FbUser }
  | { status: "disabled"; user: FbUser }
  /** Test mode: test database madhe ajun profile nahi (sync kela nahi). */
  | { status: "testEmpty"; user: FbUser }
  | { status: "ready"; user: FbUser; profile: AdminProfile };

const SessionContext = createContext<Session>({ status: "loading" });

/** Role badal nantar token ekdach refresh (claim nasel tar loop nako). */
const refreshed = new Set<string>();

export const toDate = (v: unknown): Date | null =>
  v && typeof (v as { toDate?: () => Date }).toDate === "function" ? (v as { toDate: () => Date }).toDate() : null;

/** DEV-000231: the only account that can be Master (functions `MASTER_EMAIL`). */
export const MASTER_EMAIL = "r@multisarv.com";

export function toProfile(uid: string, d: Record<string, unknown>): AdminProfile {
  const master = d.role === "master" && String(d.email ?? "").toLowerCase() === MASTER_EMAIL;
  return {
    uid,
    name: String(d.name ?? ""),
    email: String(d.email ?? ""),
    role: master ? "master" : d.role === "superAdmin" || d.role === "master" ? "superAdmin" : "admin",
    roleId: typeof d.roleId === "string" && d.roleId ? d.roleId : null,
    active: d.active !== false,
    projects: (d.projects as AdminProfile["projects"]) ?? {},
    modules: (d.modules as AdminProfile["modules"]) ?? {},
    projectAccess: Array.isArray(d.projectAccess) ? (d.projectAccess as string[]) : null,
    sarviAccess: d.sarviAccess === true,
    createdAt: toDate(d.createdAt),
    lastSeenAt: toDate(d.lastSeenAt),
  };
}

/** Core login + live admin profile — access badalla ki UI lagech badalto. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>(() =>
    CORE.firebase ? { status: "loading" } : { status: "unconfigured" },
  );

  useEffect(() => {
    if (!CORE.firebase) return;
    const { auth, db } = core();
    let stopProfile: (() => void) | undefined;
    // DEV-000179: Sarvi's preview test signs in with a short-lived token from the runner (no password). Test builds
    // only; the token belongs to a tester account that has no claims and no live profile.
    const hashToken = TEST_MODE ? new URLSearchParams(location.hash.slice(1)).get("sarvi-token") : null;
    if (hashToken) {
      history.replaceState(null, "", location.pathname + location.search);
      signInWithCustomToken(auth, hashToken).catch(() => {});
    }
    const stopAuth = onIdTokenChanged(auth, (user) => {
      stopProfile?.();
      stopProfile = undefined;
      if (!user) return setSession({ status: "signedOut" });
      // Test mode fakt super admin ani Developer sathi — itaranna live la parat.
      if (TEST_MODE)
        user
          .getIdTokenResult()
          .then(async (r) => {
            if (r.claims.superAdmin === true) return;
            const me = (await getDoc(doc(db, "admins", user.uid))).data();
            const role = me?.roleId ? (await getDoc(doc(db, "roles", String(me.roleId)))).data() : undefined;
            if (!isDevRoleName(role?.name)) setTestMode(false);
          })
          .catch(() => setTestMode(false));
      stopProfile = onSnapshot(
        doc(db, "admins", user.uid),
        (snap) => {
          if (!snap.exists()) return setSession({ status: TEST_MODE ? "testEmpty" : "noProfile", user });
          const profile = toProfile(user.uid, snap.data());
          setSession(profile.active ? { status: "ready", user, profile } : { status: "disabled", user });
          // Role badalla (super admin kela / kadhla) — `superAdmin` claim sathi token taja.
          user
            .getIdTokenResult()
            .then((r) => {
              const key = `${user.uid}:${profile.role}`;
              const okSuper = (r.claims.superAdmin === true) === (profile.role !== "admin");
              const okMaster = (r.claims.master === true) === (profile.role === "master");
              if ((okSuper && okMaster) || refreshed.has(key)) return;
              refreshed.add(key);
              return user.getIdToken(true);
            })
            .catch(() => {});
        },
        () => setSession({ status: TEST_MODE ? "testEmpty" : "noProfile", user }),
      );
    });
    return () => {
      stopProfile?.();
      stopAuth();
    };
  }, []);

  // Login asel tar projects registry live (navin project add zala ki lagech).
  const uid = session.status === "ready" || session.status === "noProfile" || session.status === "disabled" ? session.user.uid : null;
  useEffect(() => {
    if (!uid) return;
    const stop = startProjects();
    return () => {
      stop();
      resetProjects();
    };
  }, [uid]);

  // Heartbeat while the app is open and visible: keeps "last active" fresh and drives the green online dot on Users.
  const ready = session.status === "ready";
  useEffect(() => {
    if (!ready) return;
    const beat = () => {
      if (document.visibilityState === "visible") callCore("adminHeartbeat", {}).catch(() => {});
    };
    beat();
    const id = setInterval(beat, 60_000);
    document.addEventListener("visibilitychange", beat);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", beat);
    };
  }, [ready]);

  // Admin disable / access kadhla ki project sessions pan band.
  useEffect(() => {
    if (session.status === "disabled") signOutAll();
  }, [session.status]);

  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}

export const useSession = () => useContext(SessionContext);

/** Fakt `ready` session aat (RequireSession nantar). */
export function useAdmin(): AdminProfile {
  const s = useSession();
  if (s.status !== "ready") throw new Error("useAdmin outside ready session");
  return s.profile;
}

/** Super admin level or above — Master counts as a super admin. */
export const isSuper = (p: AdminProfile | null | undefined) => p?.role === "superAdmin" || p?.role === "master";
export const isMaster = (p: AdminProfile | null | undefined) => p?.role === "master";
/** May open Sarvi and give it work (approving its work is `isMaster` only). */
export const hasSarvi = (p: AdminProfile | null | undefined) => isMaster(p) || (!!p?.active && p.sarviAccess === true);

/**
 * May this user see this project? Master: every project. Everyone else (super admins and admins too): only the projects
 * in Project Access. Without Project Access yet (not migrated) the old rules apply, so a rollout locks nobody out.
 */
export function canProject(p: AdminProfile | null | undefined, projectId: string): boolean {
  if (!p?.active) return false;
  if (p.role === "master") return true;
  if (p.projectAccess) return p.projectAccess.includes(projectId);
  return p.role === "superAdmin" || projectId === "multisarv" || !!p.projects[projectId]?.length;
}

/** Settings → Roles madhla "Developer" role (server `testEnv.ts` pan hech tapasto). */
export const isDevRoleName = (name: unknown) => /develop/i.test(String(name ?? ""));

/** User cha role (Settings → Roles) che naav — live. */
export function useRoleName(p: AdminProfile | null | undefined) {
  const roleId = p?.roleId ?? null;
  const [name, setName] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    if (!roleId || !CORE.firebase) return;
    return onSnapshot(
      doc(core().db, "roles", roleId),
      (snap) => setName({ id: roleId, name: String(snap.get("name") ?? "") }),
      () => setName({ id: roleId, name: "" }),
    );
  }, [roleId]);
  return roleId && name?.id === roleId ? name.name : null;
}

/** Live ⇄ Test option: super admin ani Developer. */
export function useCanTest(p: AdminProfile | null | undefined) {
  const role = useRoleName(p);
  return isSuper(p) || (!!p?.active && isDevRoleName(role));
}

/** Ya project che menus — super admin `*`, access nasel tar null. */
export function projectMenus(p: AdminProfile | null | undefined, projectId: string): string[] | null {
  if (!p?.active || !canProject(p, projectId)) return null;
  if (p.role !== "admin") return ["*"];
  const menus = p.projects[projectId];
  return menus?.length ? menus : null;
}

/** Master module permission (super admin la sagle). Server pan hech tapasto. */
export const canModule = (p: AdminProfile | null | undefined, module: ModuleKey, perm: ModulePerm) =>
  !!p?.active && (p.role !== "admin" || !!p.modules[module]?.includes(perm));

/** Admin la access aslele projects (live — super admin ne navin add kela ki lagech). */
export function useVisibleProjects(p: AdminProfile) {
  return useProjects().filter((pr) => projectMenus(p, pr.id));
}

export async function signIn(email: string, password: string) {
  const { auth } = core();
  auth.languageCode = getLang();
  await signInWithEmailAndPassword(auth, email.trim(), password);
  // Login nantar push token navin (server var user cha ekach token).
  await import("@/lib/corePush").then((m) => m.markLoginForPush()).catch(() => {});
}

export async function resetPassword(email: string) {
  const { auth } = core();
  auth.languageCode = getLang();
  await sendPasswordResetEmail(auth, email.trim());
}

/** Core ani sagle projects madhun logout. */
export async function signOutAll() {
  // Ya browser cha chat push token kadha (dusra user login karel tar tyala junya user che messages nakot).
  await import("@/lib/corePush").then((m) => m.dropCorePush()).catch(() => {});
  await Promise.all(
    getProjects()
      .filter((p) => p.firebase)
      .map((p) => signOut(services(p).auth).catch(() => {})),
  );
  if (CORE.firebase) await signOut(core().auth);
}
