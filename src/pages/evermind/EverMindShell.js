import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, LogOut, Menu, Moon, RefreshCw, ShieldCheck, Sun, X } from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation } from "react-router-dom";
import { ChatDock } from "@/components/chat/ChatDock";
import { CallLayer } from "@/components/chat/calls";
import { Backdrop } from "@/components/layout/Backdrop";
import { LanguageMenu } from "@/components/layout/LanguageMenu";
import { EVERMIND_NAV, evermindMenuForPath } from "@/components/layout/nav";
import { ProjectSwitcher } from "@/components/layout/ProjectSwitcher";
import { Avatar, Button, Card, EmptyState, Spinner } from "@/components/ui/primitives";
import { allows, useProject } from "@/context/project";
import { isSuper, signOutAll, useAdmin } from "@/context/session";
import { useTheme } from "@/context/theme";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";
function Sidebar({ onNavigate }) {
    const { project, menus } = useProject();
    const me = useAdmin();
    const nav = EVERMIND_NAV.filter((n) => allows(menus, n.menu));
    const groups = [...new Set(nav.map((n) => n.group))];
    return (_jsxs("div", { className: "flex h-full flex-col gap-4 p-3", children: [_jsx(ProjectSwitcher, { current: project }), _jsx("nav", { className: "flex-1 overscroll-contain space-y-4 overflow-y-auto", children: groups.map((g) => (_jsxs("div", { children: [_jsx("p", { className: "px-3 pb-1 text-[10px] font-semibold tracking-wider text-muted/80 uppercase", children: t(g) }), nav.filter((n) => n.group === g).map((n) => (_jsx(NavLink, { to: `/e/${project.id}/${n.to}`, end: n.to === "", onClick: onNavigate, className: ({ isActive }) => cn("group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition", isActive ? "bg-accent/10 text-accent" : "text-muted hover:bg-surface-2 hover:text-text"), children: ({ isActive }) => (_jsxs(_Fragment, { children: [isActive && _jsx("span", { className: "absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-accent" }), _jsx(n.icon, { className: "size-4 transition-transform group-hover:scale-110" }), _jsx("span", { className: "flex-1", children: t(n.label) })] })) }, n.to)))] }, g))) }), project.apiUrl && (_jsxs("a", { href: project.apiUrl, target: "_blank", rel: "noreferrer", className: "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-muted transition hover:bg-surface-2 hover:text-text", children: [_jsx(ExternalLink, { className: "size-4" }), t("em.openApp")] })), isSuper(me) && (_jsxs(Link, { to: "/settings/users", onClick: onNavigate, className: "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-muted transition hover:bg-surface-2 hover:text-text", children: [_jsx(ShieldCheck, { className: "size-4" }), t("master.nav.settings")] })), _jsxs("div", { className: "flex items-center gap-2.5 rounded-xl border border-border bg-surface p-2.5", children: [_jsx(Avatar, { name: me.name || me.email, seed: me.uid, size: "sm" }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "truncate text-xs font-semibold", children: me.name || t("shell.admin") }), _jsx("p", { className: "truncate text-[11px] text-muted", children: me.email })] }), _jsx(Button, { variant: "ghost", size: "icon", className: "size-8", title: t("shell.signOut"), onClick: () => signOutAll(), children: _jsx(LogOut, { className: "size-4" }) })] })] }));
}
/**
 * EverMind sarkhya project cha shell (`/e/:projectId`). Pages EverMind app chya `/api/admin/*` vapartat
 * (`@/api/evermind`), mhanun project la `apiUrl` lagto — nasel tar setup sangto.
 */
export function EverMindShell() {
    const { project, menus } = useProject();
    const me = useAdmin();
    const { theme, toggle } = useTheme();
    const [mobileNav, setMobileNav] = useState(false);
    const qc = useQueryClient();
    const fetching = useIsFetching({ queryKey: [project.id] });
    const location = useLocation();
    useEffect(() => setMobileNav(false), [location.pathname]);
    const refresh = () => qc.invalidateQueries({ queryKey: [project.id] });
    const firstAllowed = EVERMIND_NAV.find((n) => allows(menus, n.menu))?.to ?? "";
    const body = !project.apiUrl ? (_jsx(Card, { children: _jsx(EmptyState, { icon: _jsx(ExternalLink, { className: "size-5" }), title: t("em.setup.title"), description: t(isSuper(me) ? "em.setup.descSuper" : "em.setup.desc", { name: project.name }), action: isSuper(me) ? (_jsx(Link, { to: `/projects/${project.id}`, children: _jsx(Button, { size: "sm", variant: "primary", children: t("em.setup.action") }) })) : undefined }) })) : allows(menus, evermindMenuForPath(location.pathname)) ? (_jsx(Outlet, {})) : (_jsx(Navigate, { to: `/e/${project.id}/${firstAllowed}`, replace: true }));
    return (_jsxs("div", { className: "relative isolate flex min-h-full", style: { ["--accent"]: project.accent }, children: [_jsx(Backdrop, { fixed: true }), _jsx("aside", { className: "sticky top-0 hidden h-dvh w-64 shrink-0 border-r border-border bg-bg/60 backdrop-blur-xl lg:block", children: _jsx(Sidebar, {}) }), mobileNav && (_jsxs("div", { className: "fixed inset-0 z-40 lg:hidden", children: [_jsx("div", { className: "animate-fade absolute inset-0 bg-black/50", onClick: () => setMobileNav(false) }), _jsxs("aside", { className: "animate-slide-in absolute inset-y-0 left-0 w-[min(18rem,calc(100vw-4rem))] border-r border-border bg-bg/90 backdrop-blur-xl", children: [_jsx(Button, { variant: "ghost", size: "icon", className: "absolute top-3 -right-12 bg-surface", onClick: () => setMobileNav(false), children: _jsx(X, { className: "size-4" }) }), _jsx(Sidebar, { onNavigate: () => setMobileNav(false) })] })] })), _jsxs("div", { className: "flex min-w-0 flex-1 flex-col", children: [_jsxs("header", { className: "sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-bg/50 px-4 backdrop-blur-xl sm:px-6", children: [_jsx(Button, { variant: "ghost", size: "icon", className: "lg:hidden", onClick: () => setMobileNav(true), children: _jsx(Menu, { className: "size-5" }) }), _jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "truncate text-sm font-semibold", children: project.name }), project.apiUrl && _jsx("p", { className: "truncate font-mono text-[11px] text-muted", children: project.apiUrl.replace(/^https?:\/\//, "") })] }), _jsxs("div", { className: "ml-auto flex items-center gap-1", children: [_jsx(LanguageMenu, {}), _jsx(Button, { variant: "ghost", size: "icon", title: t("shell.refresh"), onClick: refresh, children: _jsx(RefreshCw, { className: cn("size-4", fetching > 0 && "animate-spin") }) }), _jsx(Button, { variant: "ghost", size: "icon", title: t("shell.theme"), onClick: toggle, children: theme === "dark" ? _jsx(Sun, { className: "size-4" }) : _jsx(Moon, { className: "size-4" }) })] })] }), _jsx("main", { className: "mx-auto w-full max-w-[1400px] flex-1 px-4 pt-6 pb-[calc(1.5rem+var(--dock-space,0px))] sm:px-6 lg:px-8", children: _jsx(Suspense, { fallback: _jsx("div", { className: "flex h-64 items-center justify-center", children: _jsx(Spinner, {}) }), children: _jsx("div", { className: "animate-rise", children: body }, location.pathname) }) })] }), _jsx(ChatDock, {}), _jsx(CallLayer, {})] }));
}
