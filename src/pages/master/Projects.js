import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, LayoutDashboard, LayoutGrid, LayoutPanelTop, List, Lock, Plug, Plus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { navFor } from "@/components/layout/nav";
import { fetchProjectQueues, projectQueueItems } from "@/components/layout/projectQueues";
import { ProjectMark } from "@/components/layout/ProjectSwitcher";
import { rise } from "@/components/ui/motion";
import { PageHeader } from "@/components/ui/data";
import { Badge, Button, Card, Segmented, Skeleton } from "@/components/ui/primitives";
import { projectBase } from "@/config/projects";
import { useProjectAuth } from "@/context/auth";
import { allows } from "@/context/project";
import { getProjects, MULTISARV_PROJECT } from "@/context/projects";
import { isSuper, useAdmin, useVisibleProjects } from "@/context/session";
import { t } from "@/i18n";
import { NoProjects } from "./Dashboard";
import { ProjectStatusBadge } from "./projects/meta";
import { ProjectDetailsDrawer } from "./projects/ProjectDetailsDrawer";
import { ConnectDrawer } from "./projects/ProjectForms";
/** Mouse chya jagi accent glow (`.spotlight`). */
const track = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
};
/** Card ani list row donhi sathi — connection, access ani pending queues. */
function useProjectState(project) {
    const auth = useProjectAuth(project);
    const notConnected = !project.builtIn && !project.firebase;
    const isAdmin = auth.status === "admin";
    const menus = isAdmin ? auth.menus : [];
    // Project shell madhla `useQueueCounts` hyach key vaparto — cache share.
    const { data, isLoading } = useQuery({
        queryKey: [project.id, "queues"],
        queryFn: () => fetchProjectQueues(project),
        enabled: isAdmin,
        staleTime: 30_000,
    });
    const status = {
        unconfigured: notConnected ? _jsx(Badge, { tone: "amber", children: t("projects.notConnected") }) : _jsx(Badge, { children: t("shell.notConfigured") }),
        loading: _jsx(Badge, { children: t("home.checking") }),
        noAccess: _jsx(Badge, { tone: "red", children: t("home.noAdmin") }),
        error: _jsx(Badge, { tone: "amber", children: t("access.home.offline") }),
        admin: (_jsx(Badge, { tone: "green", dot: true, children: t("home.connected") })),
    }[auth.status];
    const queues = projectQueueItems(project, data);
    const nav = navFor(project);
    const menuCount = menus.includes("*") ? nav.length : nav.filter((n) => allows(menus, n.menu)).length;
    const accessText = isAdmin
        ? menus.includes("*")
            ? t("access.home.fullAccess")
            : t("access.home.menuCount", { n: menuCount, total: nav.length })
        : (project.firebase?.projectId ?? "—");
    return { auth, notConnected, isAdmin, menus, isLoading, status, queues, accessText };
}
export function ProjectCard({ project, index, onConnect, }) {
    const { auth, notConnected, isAdmin, menus, isLoading, status, queues, accessText } = useProjectState(project);
    return (_jsxs(Card, { onMouseMove: track, className: "group animate-rise relative overflow-hidden transition duration-300 hover:-translate-y-1 hover:shadow-pop", style: { ["--accent"]: project.accent, ...rise(index + 1) }, children: [_jsx("div", { className: "spotlight pointer-events-none absolute inset-0 opacity-0 transition duration-300 group-hover:opacity-100" }), _jsx("div", { className: "pointer-events-none absolute -top-24 -right-24 size-56 rounded-full bg-accent/15 blur-2xl transition group-hover:bg-accent/25" }), _jsxs("div", { className: "relative p-5", children: [_jsxs("div", { className: "flex items-start justify-between gap-3", children: [_jsx("div", { className: "transition duration-300 group-hover:scale-105 group-hover:-rotate-3", children: _jsx(ProjectMark, { project: project, size: "lg" }) }), _jsx("div", { className: "flex items-center gap-1.5", children: status })] }), _jsxs("div", { className: "mt-4 flex flex-wrap items-center gap-2", children: [_jsx("h2", { className: "text-lg font-semibold", children: project.name }), _jsx(ProjectStatusBadge, { status: project.status })] }), _jsx("p", { className: "text-sm text-muted", children: project.tagline }), _jsx("p", { className: "mt-1 text-[11px] text-muted/80", children: accessText }), _jsx("div", { className: "mt-5 grid grid-cols-3 gap-2", children: queues.map((q) => {
                            const open = isAdmin && allows(menus, q.menu);
                            return (_jsxs(Link, { to: open ? `${projectBase(project)}/${q.to}` : `${projectBase(project)}`, className: "rounded-xl border border-border bg-surface-2/50 p-2.5 transition hover:border-accent/40", children: [open || !isAdmin ? _jsx(q.icon, { className: "size-3.5 text-muted" }) : _jsx(Lock, { className: "size-3.5 text-muted/60" }), isAdmin && isLoading ? (_jsx(Skeleton, { className: "mt-1.5 h-5 w-8" })) : (_jsx("p", { className: "mt-1 text-lg font-semibold tabular", children: open ? (q.value ?? 0) : "—" })), _jsx("p", { className: "text-[10px] text-muted", children: t("home.pendingQueue", { label: q.label }) })] }, q.to));
                        }) }), notConnected ? (_jsx(Button, { variant: "primary", className: "mt-5 w-full justify-center", disabled: !onConnect, onClick: onConnect, icon: _jsx(Plug, { className: "size-4" }), children: onConnect ? t("projects.connect.cta") : t("projects.notConnected") })) : (_jsx(Link, { to: `${projectBase(project)}`, className: "mt-5 block", children: _jsxs(Button, { variant: isAdmin ? "primary" : "secondary", className: "w-full justify-center", disabled: auth.status === "unconfigured" || auth.status === "noAccess", loading: auth.status === "loading", children: [t("home.openPanel"), _jsx(ArrowRight, { className: "size-4 transition group-hover:translate-x-1" })] }) })), _jsxs(Link, { to: `/projects/${project.id}`, className: "mt-2 flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium text-muted transition hover:bg-surface-2 hover:text-accent", children: [_jsx(LayoutPanelTop, { className: "size-3.5" }), " ", t("projects.overview.title")] }), onConnect && !notConnected && (_jsx("button", { type: "button", onClick: onConnect, className: "mt-2 w-full text-center text-[11px] text-muted hover:text-accent", children: t("projects.connect.again") }))] })] }));
}
const VIEW_KEY = "ms-projects-view";
/** Default List; ya session madhe nivadlela view lakshat (tab band kela ki parat List). */
const readView = () => {
    try {
        return sessionStorage.getItem(VIEW_KEY) === "grid" ? "grid" : "list";
    }
    catch {
        return "list";
    }
};
/** List view — ek project ek row. Card sarkhich mahiti ani actions. */
function ProjectRow({ project, index, onConnect }) {
    const { auth, notConnected, isAdmin, menus, isLoading, status, queues, accessText } = useProjectState(project);
    return (_jsxs("div", { className: "animate-rise flex flex-col gap-3 px-4 py-3 transition hover:bg-surface-2/40 md:flex-row md:items-center", style: { ["--accent"]: project.accent, ...rise(index) }, children: [_jsxs(Link, { to: `/projects/${project.id}`, className: "group flex min-w-0 flex-1 items-center gap-3", children: [_jsx(ProjectMark, { project: project, size: "lg" }), _jsxs("span", { className: "min-w-0", children: [_jsxs("span", { className: "flex flex-wrap items-center gap-2", children: [_jsx("span", { className: "truncate text-sm font-semibold group-hover:text-accent", children: project.name }), _jsx(ProjectStatusBadge, { status: project.status }), status] }), _jsx("span", { className: "block truncate text-xs text-muted", children: project.tagline || accessText })] })] }), _jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [queues.map((q) => {
                        const open = isAdmin && allows(menus, q.menu);
                        return (_jsxs(Link, { to: open ? `${projectBase(project)}/${q.to}` : `${projectBase(project)}`, title: t("home.pendingQueue", { label: q.label }), className: "flex items-center gap-1.5 rounded-lg border border-border bg-surface-2/50 px-2.5 py-1.5 text-xs transition hover:border-accent/40", children: [open || !isAdmin ? _jsx(q.icon, { className: "size-3.5 text-muted" }) : _jsx(Lock, { className: "size-3.5 text-muted/60" }), isAdmin && isLoading ? _jsx(Skeleton, { className: "h-4 w-5" }) : _jsx("span", { className: "font-semibold tabular", children: open ? (q.value ?? 0) : "—" })] }, q.to));
                    }), notConnected ? (_jsx(Button, { size: "sm", variant: "primary", disabled: !onConnect, onClick: onConnect, icon: _jsx(Plug, { className: "size-3.5" }), children: onConnect ? t("projects.connect.cta") : t("projects.notConnected") })) : (_jsx(Link, { to: `${projectBase(project)}`, children: _jsxs(Button, { size: "sm", variant: isAdmin ? "primary" : "secondary", disabled: auth.status === "unconfigured" || auth.status === "noAccess", loading: auth.status === "loading", children: [t("home.openPanel"), _jsx(ArrowRight, { className: "size-3.5" })] }) })), _jsx(Link, { to: `/projects/${project.id}`, title: t("projects.overview.title"), children: _jsx(Button, { size: "icon", variant: "ghost", className: "size-8", "aria-label": t("projects.overview.title"), children: _jsx(LayoutPanelTop, { className: "size-4" }) }) })] })] }));
}
/**
 * MultiSarv — master panel swatah (core `projects` madhe doc nahi, tickets
 * `MULTISARV_PROJECT` vapartat). Firebase project nasla tari list madhe pahila.
 */
function MultisarvRow({ index }) {
    const p = MULTISARV_PROJECT;
    return (_jsxs("div", { className: "animate-rise flex flex-col gap-3 px-4 py-3 transition hover:bg-surface-2/40 md:flex-row md:items-center", style: rise(index), children: [_jsxs(Link, { to: "/", className: "group flex min-w-0 flex-1 items-center gap-3", children: [_jsx(ProjectMark, { project: p, size: "lg" }), _jsxs("span", { className: "min-w-0", children: [_jsxs("span", { className: "flex flex-wrap items-center gap-2", children: [_jsx("span", { className: "truncate text-sm font-semibold group-hover:text-accent", children: p.name }), _jsx(Badge, { tone: "green", dot: true, children: t("projects.multisarv.badge") })] }), _jsx("span", { className: "block truncate text-xs text-muted", children: p.tagline })] })] }), _jsx(Link, { to: "/", children: _jsx(Button, { size: "sm", variant: "primary", icon: _jsx(LayoutDashboard, { className: "size-3.5" }), children: t("master.nav.dashboard") }) })] }));
}
function MultisarvCard({ index }) {
    const p = MULTISARV_PROJECT;
    return (_jsxs(Card, { onMouseMove: track, className: "group animate-rise relative overflow-hidden transition duration-300 hover:-translate-y-1 hover:shadow-pop", style: { ["--accent"]: p.accent, ...rise(index + 1) }, children: [_jsx("div", { className: "spotlight pointer-events-none absolute inset-0 opacity-0 transition duration-300 group-hover:opacity-100" }), _jsx("div", { className: "pointer-events-none absolute -top-24 -right-24 size-56 rounded-full bg-accent/15 blur-2xl transition group-hover:bg-accent/25" }), _jsxs("div", { className: "relative flex h-full flex-col p-5", children: [_jsxs("div", { className: "flex items-start justify-between gap-3", children: [_jsx("div", { className: "transition duration-300 group-hover:scale-105 group-hover:-rotate-3", children: _jsx(ProjectMark, { project: p, size: "lg" }) }), _jsx(Badge, { tone: "green", dot: true, children: t("projects.multisarv.badge") })] }), _jsx("h2", { className: "mt-4 text-lg font-semibold", children: p.name }), _jsx("p", { className: "text-sm text-muted", children: p.tagline }), _jsx("p", { className: "mt-1 text-[11px] text-muted/80", children: t("projects.multisarv.hint") }), _jsx(Link, { to: "/", className: "mt-auto block pt-5", children: _jsxs(Button, { variant: "primary", className: "w-full justify-center", children: [t("master.nav.dashboard"), _jsx(ArrowRight, { className: "size-4 transition group-hover:translate-x-1" })] }) })] })] }));
}
/** Projects — admin la access aslele projects. Super admin: navin project add / connect / edit. */
export function Projects() {
    const me = useAdmin();
    const sup = isSuper(me);
    const projects = useVisibleProjects(me);
    const [adding, setAdding] = useState(false);
    const [connecting, setConnecting] = useState(null);
    const [view, setView] = useState(readView);
    const changeView = (v) => {
        setView(v);
        try {
            sessionStorage.setItem(VIEW_KEY, v);
        }
        catch {
            /* private mode */
        }
    };
    const connectFor = (p) => (sup && !p.builtIn ? () => setConnecting(p) : undefined);
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("master.nav.projects"), description: t("home.intro"), actions: _jsxs(_Fragment, { children: [_jsx(Segmented, { value: view, onChange: changeView, options: [
                                { value: "list", label: _jsxs("span", { className: "inline-flex items-center gap-1.5", children: [_jsx(List, { className: "size-3.5" }), " ", t("projects.view.list")] }) },
                                { value: "grid", label: _jsxs("span", { className: "inline-flex items-center gap-1.5", children: [_jsx(LayoutGrid, { className: "size-3.5" }), " ", t("projects.view.grid")] }) },
                            ] }), sup && (_jsx(Button, { variant: "primary", icon: _jsx(Plus, { className: "size-4" }), onClick: () => setAdding(true), children: t("projects.add") }))] }) }), view === "list" ? (_jsxs(Card, { className: "divide-y divide-border overflow-hidden", children: [_jsx(MultisarvRow, { index: 0 }), projects.map((p, i) => (_jsx(ProjectRow, { project: p, index: i + 1, onConnect: connectFor(p) }, p.id))), sup && (_jsxs("button", { type: "button", onClick: () => setAdding(true), className: "flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium text-muted transition hover:bg-surface-2/60 hover:text-accent", children: [_jsx("span", { className: "flex size-11 items-center justify-center rounded-xl border-2 border-dashed border-border", children: _jsx(Plus, { className: "size-4" }) }), t("projects.add")] }))] })) : (_jsxs("div", { className: "grid gap-5 sm:grid-cols-2 xl:grid-cols-3", children: [_jsx(MultisarvCard, { index: 0 }), projects.map((p, i) => (_jsx(ProjectCard, { project: p, index: i, onConnect: connectFor(p) }, p.id))), sup && (_jsxs("button", { type: "button", onClick: () => setAdding(true), className: "group animate-rise flex min-h-64 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border bg-surface/40 p-6 text-center transition hover:border-accent/50 hover:bg-surface/70", style: rise(projects.length + 1), children: [_jsx("span", { className: "flex size-11 items-center justify-center rounded-xl bg-accent/10 text-accent transition group-hover:scale-110 group-hover:rotate-90", children: _jsx(Plus, { className: "size-5" }) }), _jsx("p", { className: "mt-3 text-sm font-semibold", children: t("projects.add") }), _jsx("p", { className: "mt-1 max-w-56 text-xs leading-relaxed text-muted", children: t("projects.addCardHint") })] }))] })), projects.length === 0 && !sup && (_jsx("div", { className: "mt-5", children: _jsx(NoProjects, {}) })), _jsx(ProjectDetailsDrawer, { open: adding, onClose: () => setAdding(false), onSaved: (id) => {
                    // Lagech connect karayla — store madhe aala ki drawer ughdel.
                    setTimeout(() => {
                        const p = getProjects().find((x) => x.id === id);
                        if (p)
                            setConnecting(p);
                    }, 600);
                } }), _jsx(ConnectDrawer, { project: connecting, onClose: () => setConnecting(null) })] }));
}
