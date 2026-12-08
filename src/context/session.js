import { jsx as _jsx } from "react/jsx-runtime";
import { onIdTokenChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { createContext, useContext, useEffect, useState } from "react";
import { CORE } from "@/config/projects";
import { getLang } from "@/i18n";
import { setTestMode, TEST_MODE } from "@/lib/env";
import { core, services } from "@/lib/firebase";
import { getProjects, resetProjects, startProjects, useProjects } from "./projects";
export const MODULE_PERMS = ["view", "raise", "edit", "assign", "status"];
export const MODULE_KEYS = ["clientTickets", "devTickets", "projectRegistry"];
/** Pratyek module chya permissions (server `MODULES` sobat same). */
export const PERMS_OF = {
    clientTickets: MODULE_PERMS,
    devTickets: MODULE_PERMS,
    projectRegistry: ["view"],
};
const SessionContext = createContext({ status: "loading" });
/** Role badal nantar token ekdach refresh (claim nasel tar loop nako). */
const refreshed = new Set();
export const toDate = (v) => v && typeof v.toDate === "function" ? v.toDate() : null;
export function toProfile(uid, d) {
    return {
        uid,
        name: String(d.name ?? ""),
        email: String(d.email ?? ""),
        role: d.role === "superAdmin" ? "superAdmin" : "admin",
        roleId: typeof d.roleId === "string" && d.roleId ? d.roleId : null,
        active: d.active !== false,
        projects: d.projects ?? {},
        modules: d.modules ?? {},
        createdAt: toDate(d.createdAt),
        lastSeenAt: toDate(d.lastSeenAt),
    };
}
/** Core login + live admin profile — access badalla ki UI lagech badalto. */
export function SessionProvider({ children }) {
    const [session, setSession] = useState(() => CORE.firebase ? { status: "loading" } : { status: "unconfigured" });
    useEffect(() => {
        if (!CORE.firebase)
            return;
        const { auth, db } = core();
        let stopProfile;
        const stopAuth = onIdTokenChanged(auth, (user) => {
            stopProfile?.();
            stopProfile = undefined;
            if (!user)
                return setSession({ status: "signedOut" });
            // Test mode fakt super admin sathi — itaranna live la parat.
            if (TEST_MODE)
                user
                    .getIdTokenResult()
                    .then((r) => r.claims.superAdmin !== true && setTestMode(false))
                    .catch(() => { });
            stopProfile = onSnapshot(doc(db, "admins", user.uid), (snap) => {
                if (!snap.exists())
                    return setSession({ status: TEST_MODE ? "testEmpty" : "noProfile", user });
                const profile = toProfile(user.uid, snap.data());
                setSession(profile.active ? { status: "ready", user, profile } : { status: "disabled", user });
                // Role badalla (super admin kela / kadhla) — `superAdmin` claim sathi token taja.
                user
                    .getIdTokenResult()
                    .then((r) => {
                    const key = `${user.uid}:${profile.role}`;
                    if ((r.claims.superAdmin === true) === (profile.role === "superAdmin") || refreshed.has(key))
                        return;
                    refreshed.add(key);
                    return user.getIdToken(true);
                })
                    .catch(() => { });
            }, () => setSession({ status: TEST_MODE ? "testEmpty" : "noProfile", user }));
        });
        return () => {
            stopProfile?.();
            stopAuth();
        };
    }, []);
    // Login asel tar projects registry live (navin project add zala ki lagech).
    const uid = session.status === "ready" || session.status === "noProfile" || session.status === "disabled" ? session.user.uid : null;
    useEffect(() => {
        if (!uid)
            return;
        const stop = startProjects();
        return () => {
            stop();
            resetProjects();
        };
    }, [uid]);
    // Admin disable / access kadhla ki project sessions pan band.
    useEffect(() => {
        if (session.status === "disabled")
            signOutAll();
    }, [session.status]);
    return _jsx(SessionContext.Provider, { value: session, children: children });
}
export const useSession = () => useContext(SessionContext);
/** Fakt `ready` session aat (RequireSession nantar). */
export function useAdmin() {
    const s = useSession();
    if (s.status !== "ready")
        throw new Error("useAdmin outside ready session");
    return s.profile;
}
export const isSuper = (p) => p?.role === "superAdmin";
/** Ya project che menus — super admin `*`, access nasel tar null. */
export function projectMenus(p, projectId) {
    if (!p?.active)
        return null;
    if (p.role === "superAdmin")
        return ["*"];
    const menus = p.projects[projectId];
    return menus?.length ? menus : null;
}
/** Master module permission (super admin la sagle). Server pan hech tapasto. */
export const canModule = (p, module, perm) => !!p?.active && (p.role === "superAdmin" || !!p.modules[module]?.includes(perm));
/** Admin la access aslele projects (live — super admin ne navin add kela ki lagech). */
export function useVisibleProjects(p) {
    return useProjects().filter((pr) => projectMenus(p, pr.id));
}
export async function signIn(email, password) {
    const { auth } = core();
    auth.languageCode = getLang();
    await signInWithEmailAndPassword(auth, email.trim(), password);
    // Login nantar push token navin (server var user cha ekach token).
    await import("@/lib/corePush").then((m) => m.markLoginForPush()).catch(() => { });
}
export async function resetPassword(email) {
    const { auth } = core();
    auth.languageCode = getLang();
    await sendPasswordResetEmail(auth, email.trim());
}
/** Core ani sagle projects madhun logout. */
export async function signOutAll() {
    // Ya browser cha chat push token kadha (dusra user login karel tar tyala junya user che messages nakot).
    await import("@/lib/corePush").then((m) => m.dropCorePush()).catch(() => { });
    await Promise.all(getProjects()
        .filter((p) => p.firebase)
        .map((p) => signOut(services(p).auth).catch(() => { })));
    if (CORE.firebase)
        await signOut(core().auth);
}
