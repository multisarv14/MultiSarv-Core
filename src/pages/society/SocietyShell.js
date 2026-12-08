import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useIsFetching, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, LogOut, Menu, Moon, RefreshCw, ShieldCheck, Sun, X } from "lucide-react";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation } from "react-router-dom";
import { listSocieties } from "@/api/society";
import { ChatDock } from "@/components/chat/ChatDock";
import { CallLayer } from "@/components/chat/calls";
import { Backdrop } from "@/components/layout/Backdrop";
import { LanguageMenu } from "@/components/layout/LanguageMenu";
import { SOCIETY_NAV, societyMenuForPath } from "@/components/layout/nav";
import { ProjectSwitcher } from "@/components/layout/ProjectSwitcher";
import { ErrorState } from "@/components/ui/data";
import { Avatar, Button, Card, EmptyState, Select, Spinner } from "@/components/ui/primitives";
import { allows, useProject } from "@/context/project";
import { isSuper, signOutAll, useAdmin } from "@/context/session";
import { useTheme } from "@/context/theme";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";
import { saveSociety, savedSociety, SocietyContext, useSociety } from "./state";
function SocietyPicker() {
    const { societies, current, select } = useSociety();
    if (societies.length === 0)
        return null;
    return (_jsxs("div", { children: [_jsx("p", { className: "px-1 pb-1 text-[10px] font-semibold tracking-wider text-muted/80 uppercase", children: t("soc.picker.label") }), _jsx(Select, { value: current?.code ?? "", onChange: (e) => select(e.target.value), title: t("soc.picker.label"), children: societies.map((s) => (_jsxs("option", { value: s.code, children: [s.name, " \u00B7 ", s.code] }, s.code))) })] }));
}
function Sidebar({ onNavigate }) {
    const { project, menus } = useProject();
    const me = useAdmin();
    const nav = SOCIETY_NAV.filter((n) => allows(menus, n.menu));
    const groups = [...new Set(nav.map((n) => n.group))];
    return (_jsxs("div", { className: "flex h-full flex-col gap-4 p-3", children: [_jsx(ProjectSwitcher, { current: project }), _jsx(SocietyPicker, {}), _jsx("nav", { className: "flex-1 overscroll-contain space-y-4 overflow-y-auto", children: groups.map((g) => (_jsxs("div", { children: [_jsx("p", { className: "px-3 pb-1 text-[10px] font-semibold tracking-wider text-muted/80 uppercase", children: t(g) }), nav.filter((n) => n.group === g).map((n) => (_jsx(NavLink, { to: `/s/${project.id}/${n.to}`, end: n.to === "", onClick: onNavigate, className: ({ isActive }) => cn("group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition", isActive ? "bg-accent/10 text-accent" : "text-muted hover:bg-surface-2 hover:text-text"), children: ({ isActive }) => (_jsxs(_Fragment, { children: [isActive && _jsx("span", { className: "absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-accent" }), _jsx(n.icon, { className: "size-4 transition-transform group-hover:scale-110" }), _jsx("span", { className: "flex-1", children: t(n.label) })] })) }, n.to)))] }, g))) }), isSuper(me) && (_jsxs(Link, { to: "/settings/users", onClick: onNavigate, className: "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-muted transition hover:bg-surface-2 hover:text-text", children: [_jsx(ShieldCheck, { className: "size-4" }), t("master.nav.settings")] })), _jsxs("div", { className: "flex items-center gap-2.5 rounded-xl border border-border bg-surface p-2.5", children: [_jsx(Avatar, { name: me.name || me.email, seed: me.uid, size: "sm" }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "truncate text-xs font-semibold", children: me.name || t("shell.admin") }), _jsx("p", { className: "truncate text-[11px] text-muted", children: me.email })] }), _jsx(Button, { variant: "ghost", size: "icon", className: "size-8", title: t("shell.signOut"), onClick: () => signOutAll(), children: _jsx(LogOut, { className: "size-4" }) })] })] }));
}
/**
 * SocietySarv sarkhya project cha shell (`/s/:projectId`). NOAI `AppShell` sarkhach disto,
 * pan NOAI che bhag (task / user drawers, admin inbox, push) nahit — te `users` collection
 * vapartat je SocietySarv madhe nahi.
 */
export function SocietyShell() {
    const { project, menus } = useProject();
    const { theme, toggle } = useTheme();
    const [mobileNav, setMobileNav] = useState(false);
    const qc = useQueryClient();
    const fetching = useIsFetching({ queryKey: [project.id] });
    const location = useLocation();
    const [picked, setPicked] = useState(() => savedSociety(project.id));
    const list = useQuery({
        queryKey: [project.id, "societies"],
        queryFn: () => listSocieties(project),
        staleTime: 60_000,
    });
    useEffect(() => setMobileNav(false), [location.pathname]);
    const ctx = useMemo(() => {
        const societies = list.data ?? [];
        const current = societies.find((s) => s.code === picked) ?? societies[0] ?? null;
        return {
            societies,
            current,
            select: (code) => {
                saveSociety(project.id, code);
                setPicked(code);
            },
        };
    }, [list.data, picked, project.id]);
    const refresh = () => qc.invalidateQueries({ queryKey: [project.id] });
    const firstAllowed = SOCIETY_NAV.find((n) => allows(menus, n.menu))?.to ?? "";
    const body = list.error ? (_jsx(ErrorState, { error: list.error, onRetry: list.refetch })) : list.isLoading ? (_jsx("div", { className: "flex h-64 items-center justify-center", children: _jsx(Spinner, {}) })) : !ctx.current ? (_jsx(Card, { children: _jsx(EmptyState, { icon: _jsx(Building2, { className: "size-5" }), title: t("soc.empty.title"), description: t("soc.empty.desc") }) })) : allows(menus, societyMenuForPath(location.pathname)) ? (_jsx(Outlet, {})) : (_jsx(Navigate, { to: `/s/${project.id}/${firstAllowed}`, replace: true }));
    return (_jsx(SocietyContext.Provider, { value: ctx, children: _jsxs("div", { className: "relative isolate flex min-h-full", style: { ["--accent"]: project.accent }, children: [_jsx(Backdrop, { fixed: true }), _jsx("aside", { className: "sticky top-0 hidden h-dvh w-64 shrink-0 border-r border-border bg-bg/60 backdrop-blur-xl lg:block", children: _jsx(Sidebar, {}) }), mobileNav && (_jsxs("div", { className: "fixed inset-0 z-40 lg:hidden", children: [_jsx("div", { className: "animate-fade absolute inset-0 bg-black/50", onClick: () => setMobileNav(false) }), _jsxs("aside", { className: "animate-slide-in absolute inset-y-0 left-0 w-[min(18rem,calc(100vw-4rem))] border-r border-border bg-bg/90 backdrop-blur-xl", children: [_jsx(Button, { variant: "ghost", size: "icon", className: "absolute top-3 -right-12 bg-surface", onClick: () => setMobileNav(false), children: _jsx(X, { className: "size-4" }) }), _jsx(Sidebar, { onNavigate: () => setMobileNav(false) })] })] })), _jsxs("div", { className: "flex min-w-0 flex-1 flex-col", children: [_jsxs("header", { className: "sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-bg/50 px-4 backdrop-blur-xl sm:px-6", children: [_jsx(Button, { variant: "ghost", size: "icon", className: "lg:hidden", onClick: () => setMobileNav(true), children: _jsx(Menu, { className: "size-5" }) }), _jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "truncate text-sm font-semibold", children: ctx.current?.name ?? project.name }), ctx.current && _jsx("p", { className: "truncate font-mono text-[11px] text-muted", children: ctx.current.code })] }), _jsxs("div", { className: "ml-auto flex items-center gap-1", children: [_jsx(LanguageMenu, {}), _jsx(Button, { variant: "ghost", size: "icon", title: t("shell.refresh"), onClick: refresh, children: _jsx(RefreshCw, { className: cn("size-4", fetching > 0 && "animate-spin") }) }), _jsx(Button, { variant: "ghost", size: "icon", title: t("shell.theme"), onClick: toggle, children: theme === "dark" ? _jsx(Sun, { className: "size-4" }) : _jsx(Moon, { className: "size-4" }) })] })] }), _jsx("main", { className: "mx-auto w-full max-w-[1400px] flex-1 px-4 pt-6 pb-[calc(1.5rem+var(--dock-space,0px))] sm:px-6 lg:px-8", children: _jsx(Suspense, { fallback: _jsx("div", { className: "flex h-64 items-center justify-center", children: _jsx(Spinner, {}) }), children: _jsx("div", { className: "animate-rise", children: body }, `${location.pathname}:${ctx.current?.code ?? ""}`) }) })] }), _jsx(ChatDock, {}), _jsx(CallLayer, {})] }) }));
}
