import { collection, onSnapshot } from "firebase/firestore";
import { useSyncExternalStore } from "react";
import { BUILT_IN_PROJECTS, PROJECT_STATUSES, PROJECT_TEMPLATES } from "@/config/projects";
import { core } from "@/lib/firebase";
import { toDate } from "./session";
/**
 * Projects registry = code madhle (NOAI) + super admin ne add kelele (core `projects`).
 * Login nantar SessionProvider `startProjects()` karto; RequireSession load hoiparyant thambto.
 */
let dynamic = [];
let all = BUILT_IN_PROJECTS;
let loaded = false;
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());
/** Overview fields — dynamic project ani built-in overlay donhi sathi. */
const details = (d) => ({
    logo: d.logo ?? null,
    client: d.client ?? "",
    description: d.description ?? "",
    // Juna status (completed / cancelled) Firestore madhe tasach rahto; UI la "status nahi".
    status: PROJECT_STATUSES.find((s) => s === d.status),
    projectType: d.projectType ?? undefined,
    startDate: d.startDate ?? null,
    endDate: d.endDate ?? null,
    manager: d.manager ?? null,
    team: d.team ?? [],
    createdAt: toDate(d.createdAt),
    updatedAt: toDate(d.updatedAt),
    createdBy: typeof d.createdBy === "object" ? d.createdBy : null,
});
const toDef = (id, d) => ({
    ...details(d),
    id,
    name: String(d.name ?? id),
    tagline: String(d.tagline ?? ""),
    accent: String(d.accent ?? "#6366f1"),
    region: String(d.region ?? "asia-south1"),
    currency: "INR",
    phonePrefix: "+91",
    platformFeePercent: 10,
    firebase: d.connected === true && d.firebase ? d.firebase : null,
    // Core `type` — juna / rikama = marketplace (NOAI sarkha).
    template: PROJECT_TEMPLATES.find((x) => x === d.type) ?? "marketplace",
    databaseId: typeof d.databaseId === "string" && d.databaseId ? d.databaseId : undefined,
    apiUrl: typeof d.apiUrl === "string" && d.apiUrl ? d.apiUrl : undefined,
    vapidKey: d.vapidKey ?? undefined,
    builtIn: false,
});
export function startProjects() {
    return onSnapshot(collection(core().db, "projects"), (snap) => {
        // `builtIn: true` doc = NOAI sarkhya built-in project chi overview mahiti (overlay).
        const overlay = new Map(snap.docs.filter((d) => d.get("builtIn") === true).map((d) => [d.id, d.data()]));
        dynamic = snap.docs
            .filter((d) => d.get("builtIn") !== true)
            .map((d) => toDef(d.id, d.data()))
            .sort((a, b) => a.name.localeCompare(b.name));
        const builtIn = BUILT_IN_PROJECTS.map((p) => {
            const o = overlay.get(p.id);
            if (!o)
                return p;
            return {
                ...p,
                ...details(o),
                name: o.name || p.name,
                tagline: o.tagline ?? p.tagline,
                accent: o.accent || p.accent,
                vapidKey: o.vapidKey || p.vapidKey,
            };
        });
        all = [...builtIn, ...dynamic];
        loaded = true;
        emit();
    }, () => {
        loaded = true;
        emit();
    });
}
export function resetProjects() {
    dynamic = [];
    all = BUILT_IN_PROJECTS;
    loaded = false;
    emit();
}
const subscribe = (l) => {
    listeners.add(l);
    return () => listeners.delete(l);
};
export const getProjects = () => all;
export const findProject = (id) => all.find((p) => p.id === id);
/** Sagle projects (live). */
export const useProjects = () => useSyncExternalStore(subscribe, getProjects);
export const useProjectsLoaded = () => useSyncExternalStore(subscribe, () => loaded);
/** Tickets sathi — master panel swatah (Firebase project nahi). Core `MULTISARV_ID` sobat same. */
export const MULTISARV_PROJECT = {
    id: "multisarv",
    name: "MultiSarv",
    tagline: "Master admin panel",
    accent: "#6366f1",
    region: "asia-south1",
    currency: "INR",
    phonePrefix: "+91",
    platformFeePercent: 0,
    firebase: null,
    builtIn: true,
};
export const findTicketProject = (id) => (id === MULTISARV_PROJECT.id ? MULTISARV_PROJECT : findProject(id));
