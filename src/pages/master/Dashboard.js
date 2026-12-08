import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Building2, Crown, FolderKanban, KeyRound, Lock, ShieldCheck, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { fetchProjectQueues, projectQueueItems } from "@/components/layout/projectQueues";
import { ProjectMark } from "@/components/layout/ProjectSwitcher";
import { TestModeToggle } from "@/components/layout/TestMode";
import { CountUp, rise } from "@/components/ui/motion";
import { StatCard } from "@/components/ui/data";
import { Badge, Card, CardHeader, Skeleton } from "@/components/ui/primitives";
import { projectBase } from "@/config/projects";
import { useProjectAuth } from "@/context/auth";
import { useCompany } from "@/context/company";
import { allows } from "@/context/project";
import { isSuper, useAdmin, useVisibleProjects } from "@/context/session";
import { t } from "@/i18n";
import { num } from "@/lib/format";
import { useAdmins } from "./admins";
export function NoProjects() {
    return (_jsxs(Card, { className: "animate-pop mx-auto max-w-md p-8 text-center", children: [_jsx("span", { className: "mx-auto flex size-12 items-center justify-center rounded-2xl bg-surface-2 text-muted", children: _jsx(Lock, { className: "size-5" }) }), _jsx("p", { className: "mt-4 text-sm font-semibold", children: t("access.home.noProjects") }), _jsx("p", { className: "mt-1 text-xs text-muted", children: t("access.home.noProjectsHint") })] }));
}
/** Ek project chi oli — connection ani pending queues. */
function ProjectRow({ project, index }) {
    const auth = useProjectAuth(project);
    const isAdmin = auth.status === "admin";
    const menus = isAdmin ? auth.menus : [];
    // Projects page ani project shell hich key vapartat — cache share.
    const { data, isLoading } = useQuery({
        queryKey: [project.id, "queues"],
        queryFn: () => fetchProjectQueues(project),
        enabled: isAdmin,
        staleTime: 30_000,
    });
    const queues = projectQueueItems(project, data);
    return (_jsx("li", { className: "animate-rise", style: { ["--accent"]: project.accent, ...rise(index + 4) }, children: _jsxs("div", { className: "group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 rounded-xl px-3 py-3 transition hover:bg-surface-2/60 sm:grid-cols-[minmax(0,1fr)_auto_9.5rem]", children: [_jsxs(Link, { to: `${projectBase(project)}`, className: "flex min-w-0 items-center gap-3", children: [_jsx(ProjectMark, { project: project }), _jsxs("span", { className: "min-w-0", children: [_jsx("span", { className: "block truncate text-sm font-semibold group-hover:text-accent", children: project.name }), _jsx("span", { className: "block truncate text-[11px] text-muted", title: project.tagline, children: project.tagline })] })] }), _jsx("div", { className: "order-last col-span-2 flex flex-wrap items-center gap-2 empty:hidden sm:order-none sm:empty:flex sm:col-span-1 sm:justify-end", children: queues.map((q) => {
                        const open = isAdmin && allows(menus, q.menu);
                        return (_jsxs(Link, { to: open ? `${projectBase(project)}/${q.to}` : `${projectBase(project)}`, title: t("home.pendingQueue", { label: q.label }), className: "flex min-w-16 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs transition hover:border-accent/40", children: [open ? _jsx(q.icon, { className: "size-3.5 text-muted" }) : _jsx(Lock, { className: "size-3.5 text-muted/60" }), open && isLoading ? _jsx(Skeleton, { className: "h-4 w-5" }) : _jsx("span", { className: "font-semibold tabular", children: open ? (q.value ?? 0) : "—" })] }, q.to));
                    }) }), _jsxs("div", { className: "flex items-center justify-end gap-2 whitespace-nowrap", children: [auth.status === "admin" ? (_jsx(Badge, { tone: "green", dot: true, children: t("home.connected") })) : auth.status === "loading" ? (_jsx(Badge, { children: t("home.checking") })) : auth.status === "error" ? (_jsx(Badge, { tone: "amber", children: t("access.home.offline") })) : (_jsx(Badge, { tone: "red", children: t("home.noAdmin") })), _jsx(ArrowRight, { className: "size-4 text-muted transition group-hover:translate-x-0.5 group-hover:text-accent" })] })] }) }));
}
/** Master Dashboard — landing: swagat, sankhya, projects cha aadhava. */
export function Dashboard() {
    const me = useAdmin();
    const sup = isSuper(me);
    const projects = useVisibleProjects(me);
    const { admins } = useAdmins(sup);
    const company = useCompany();
    const first = (me.name || me.email).split(/[\s@]/)[0];
    const shortcuts = [
        { to: "/settings/users", icon: Users, label: "master.nav.users" },
        { to: "/settings/access", icon: KeyRound, label: "master.nav.access" },
        { to: "/settings/company", icon: Building2, label: "master.nav.company" },
    ];
    return (_jsxs(_Fragment, { children: [_jsxs("div", { className: "mb-6 flex flex-wrap items-end justify-between gap-3", children: [_jsxs("div", { className: "min-w-0", children: [_jsxs("p", { className: "text-sm text-muted", children: [t("access.home.greeting", { name: first }), " ", _jsx("span", { className: "animate-wave", children: "\uD83D\uDC4B" })] }), _jsx("h1", { className: "mt-1 text-2xl font-semibold tracking-tight sm:text-3xl", children: _jsx("span", { className: "text-shine", children: company?.name || t("home.title") }) })] }), sup && _jsx(TestModeToggle, {})] }), _jsxs("div", { className: "mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4", children: [_jsx(StatCard, { index: 0, label: t("master.nav.projects"), icon: _jsx(FolderKanban, { className: "size-4" }), value: _jsx(CountUp, { value: projects.length, format: num }) }), sup ? (_jsxs(_Fragment, { children: [_jsx(StatCard, { index: 1, tone: "green", label: t("access.stat.active"), icon: _jsx(ShieldCheck, { className: "size-4" }), loading: !admins, value: _jsx(CountUp, { value: admins?.filter((a) => a.active).length ?? 0, format: num }) }), _jsx(StatCard, { index: 2, tone: "violet", label: t("access.stat.supers"), icon: _jsx(Crown, { className: "size-4" }), loading: !admins, value: _jsx(CountUp, { value: admins?.filter((a) => a.role === "superAdmin").length ?? 0, format: num }) })] })) : (_jsx(StatCard, { index: 1, tone: "blue", label: t("access.editor.role"), icon: _jsx(ShieldCheck, { className: "size-4" }), value: t("access.role.admin") })), _jsx(StatCard, { index: 3, tone: "blue", label: t("master.dash.access"), icon: _jsx(KeyRound, { className: "size-4" }), value: sup ? t("access.home.fullAccess") : _jsx(CountUp, { value: Object.values(me.projects).reduce((n, m) => n + m.length, 0), format: num }) })] }), _jsxs("div", { className: "grid items-start gap-4 lg:grid-cols-[1fr_300px]", children: [_jsxs(Card, { className: "animate-rise", style: rise(4), children: [_jsx(CardHeader, { title: t("master.dash.overview"), subtitle: t("master.dash.overviewHint"), action: _jsx(Link, { to: "/projects", className: "text-xs font-medium text-accent hover:underline", children: t("act.viewAll") }) }), projects.length === 0 ? (_jsx("div", { className: "px-5 pb-5", children: _jsx(NoProjects, {}) })) : (_jsx("ul", { className: "px-2 pb-2", children: projects.map((p, i) => (_jsx(ProjectRow, { project: p, index: i }, p.id))) }))] }), sup && (_jsxs(Card, { className: "animate-rise", style: rise(5), children: [_jsx(CardHeader, { title: t("master.nav.settings") }), _jsx("div", { className: "space-y-1 px-2 pb-2", children: shortcuts.map((s) => (_jsxs(Link, { to: s.to, className: "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition hover:bg-surface-2/60", children: [_jsx("span", { className: "flex size-8 items-center justify-center rounded-lg bg-accent/10 text-accent transition group-hover:scale-105", children: _jsx(s.icon, { className: "size-4" }) }), _jsx("span", { className: "flex-1 font-medium", children: t(s.label) }), _jsx(ArrowRight, { className: "size-4 text-muted transition group-hover:translate-x-0.5" })] }, s.to))) })] }))] })] }));
}
