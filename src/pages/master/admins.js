import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { collection, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { Check, Network, Ticket, Wrench } from "lucide-react";
import { useEffect, useState } from "react";
import { navFor } from "@/components/layout/nav";
import { ProjectMark } from "@/components/layout/ProjectSwitcher";
import { Toggle } from "@/components/ui/primitives";
import { useProjects } from "@/context/projects";
import { MODULE_KEYS, PERMS_OF, toDate, toProfile } from "@/context/session";
import { t } from "@/i18n";
import { core, errorMessage } from "@/lib/firebase";
import { cn } from "@/lib/utils";
/** Core `admins` live — super admin pahile, mag naav. */
export function useAdmins(enabled = true) {
    const [admins, setAdmins] = useState(null);
    const [error, setError] = useState(null);
    useEffect(() => {
        if (!enabled)
            return;
        return onSnapshot(collection(core().db, "admins"), (snap) => {
            const list = snap.docs.map((d) => toProfile(d.id, d.data()));
            list.sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === "superAdmin" ? -1 : 1));
            setAdmins(list);
        }, (err) => setError(errorMessage(err)));
    }, [enabled]);
    return { admins, error };
}
export function useAudit(enabled) {
    const [rows, setRows] = useState(null);
    useEffect(() => {
        if (!enabled)
            return;
        return onSnapshot(query(collection(core().db, "auditLogs"), orderBy("at", "desc"), limit(40)), (snap) => setRows(snap.docs.map((d) => {
            const x = d.data();
            return {
                id: d.id,
                action: String(x.action),
                byEmail: String(x.byEmail ?? ""),
                targetEmail: x.targetEmail ?? null,
                at: toDate(x.at),
            };
        })), () => setRows([]));
    }, [enabled]);
    return rows;
}
/** Project × menu checkbox grid — Module Access madhe. */
export function AccessMatrix({ value, onChange }) {
    const toggleProject = (id, on) => {
        const next = { ...value };
        if (on)
            next[id] = ["dashboard"];
        else
            delete next[id];
        onChange(next);
    };
    const toggleMenu = (id, menu) => {
        const cur = value[id] ?? [];
        const menus = cur.includes(menu) ? cur.filter((m) => m !== menu) : [...cur, menu];
        const next = { ...value, [id]: menus };
        if (!menus.length)
            delete next[id];
        onChange(next);
    };
    const projects = useProjects();
    // Pratyek project che menus tyachya template pramane (NOAI / SocietySarv).
    const keysOf = (id) => navFor(projects.find((p) => p.id === id)).map((n) => n.menu);
    const setAll = (id, all) => onChange({ ...value, [id]: all ? keysOf(id) : ["dashboard"] });
    return (_jsx("div", { className: "space-y-3", children: projects.map((p) => {
            const menus = value[p.id];
            const on = !!menus;
            const nav = navFor(p);
            return (_jsxs("div", { className: cn("overflow-hidden rounded-xl border transition", on ? "border-accent/40 bg-surface" : "border-border bg-surface/50"), style: { ["--accent"]: p.accent }, children: [_jsxs("div", { className: "flex items-center gap-3 p-3", children: [_jsx(ProjectMark, { project: p }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "text-sm font-semibold", children: p.name }), _jsx("p", { className: "text-[11px] text-muted", children: on ? t("access.home.menuCount", { n: menus.length, total: nav.length }) : t("access.editor.noAccess") })] }), on && (_jsx("button", { type: "button", className: "text-[11px] font-medium text-accent hover:underline", onClick: () => setAll(p.id, menus.length !== nav.length), children: menus.length === nav.length ? t("access.editor.selectNone") : t("access.editor.selectAll") })), _jsx(Toggle, { checked: on, onChange: (v) => toggleProject(p.id, v) })] }), on && (_jsx("div", { className: "animate-fade grid grid-cols-2 gap-2 border-t border-border bg-surface-2/40 p-3 sm:grid-cols-3", children: nav.map((n) => {
                            const checked = menus.includes(n.menu);
                            return (_jsxs("button", { type: "button", onClick: () => toggleMenu(p.id, n.menu), className: cn("flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition active:scale-[0.97]", checked ? "border-accent/50 bg-accent/10 text-accent" : "border-border bg-surface text-muted hover:text-text"), children: [_jsx("span", { className: cn("flex size-4 shrink-0 items-center justify-center rounded border transition", checked ? "border-accent bg-accent text-white" : "border-border"), children: checked && _jsx(Check, { className: "size-3" }) }), _jsx(n.icon, { className: "size-3.5 shrink-0" }), _jsx("span", { className: "truncate", children: t(n.label) })] }, n.menu));
                        }) }))] }, p.id));
        }) }));
}
const MODULE_META = {
    clientTickets: { label: "master.nav.clientTickets", icon: Ticket },
    devTickets: { label: "master.nav.devTickets", icon: Wrench },
    projectRegistry: { label: "master.nav.registry", icon: Network },
};
/** Master modules (Client / Dev Tickets) × permissions. Dusri permission dili ki View apoaap. */
export function ModuleMatrix({ value, onChange }) {
    const toggle = (m, p) => {
        const cur = value[m] ?? [];
        let next;
        if (cur.includes(p))
            next = p === "view" ? [] : cur.filter((x) => x !== p);
        else
            next = p === "view" || cur.includes("view") ? [...cur, p] : ["view", ...cur, p];
        const out = { ...value, [m]: next };
        if (!next.length)
            delete out[m];
        onChange(out);
    };
    const setAll = (m, all) => {
        const out = { ...value };
        if (all)
            out[m] = [...PERMS_OF[m]];
        else
            delete out[m];
        onChange(out);
    };
    return (_jsx("div", { className: "space-y-3", children: MODULE_KEYS.map((m) => {
            const perms = value[m] ?? [];
            const MODULE_PERMS = PERMS_OF[m];
            const Icon = MODULE_META[m].icon;
            return (_jsxs("div", { className: cn("overflow-hidden rounded-xl border transition", perms.length ? "border-accent/40 bg-surface" : "border-border bg-surface/50"), children: [_jsxs("div", { className: "flex items-center gap-3 p-3", children: [_jsx("span", { className: "flex size-8 items-center justify-center rounded-lg bg-accent/10 text-accent", children: _jsx(Icon, { className: "size-4" }) }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "text-sm font-semibold", children: t(MODULE_META[m].label) }), _jsx("p", { className: "text-[11px] text-muted", children: perms.length ? t("master.access.permCount", { n: perms.length, total: MODULE_PERMS.length }) : t("access.editor.noAccess") })] }), _jsx("button", { type: "button", className: "text-[11px] font-medium text-accent hover:underline", onClick: () => setAll(m, perms.length !== MODULE_PERMS.length), children: perms.length === MODULE_PERMS.length ? t("access.editor.selectNone") : t("access.editor.selectAll") })] }), _jsx("div", { className: cn("grid grid-cols-2 gap-2 border-t border-border bg-surface-2/40 p-3", MODULE_PERMS.length > 1 && "sm:grid-cols-5"), children: MODULE_PERMS.map((p) => {
                            const checked = perms.includes(p);
                            return (_jsxs("button", { type: "button", onClick: () => toggle(m, p), className: cn("flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition active:scale-[0.97]", checked ? "border-accent/50 bg-accent/10 text-accent" : "border-border bg-surface text-muted hover:text-text"), children: [_jsx("span", { className: cn("flex size-4 shrink-0 items-center justify-center rounded border transition", checked ? "border-accent bg-accent text-white" : "border-border"), children: checked && _jsx(Check, { className: "size-3" }) }), _jsx("span", { className: "truncate", children: t(`tickets.perm.${p}`) })] }, p));
                        }) })] }, m));
        }) }));
}
