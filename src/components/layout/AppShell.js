import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { LogOut, Menu, Moon, RefreshCw, Search, ShieldCheck, Sun, X } from "lucide-react";
import { Suspense, useCallback, useEffect, useState } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation } from "react-router-dom";
import { allows, useProject } from "@/context/project";
import { isSuper, signOutAll, useAdmin } from "@/context/session";
import { useTheme } from "@/context/theme";
import { registerAdminDevice } from "@/api/notifications";
import { useQueueCounts } from "@/hooks/queries";
import { getLang, t } from "@/i18n";
import { refreshPush } from "@/lib/push";
import { cn } from "@/lib/utils";
import { TaskDrawer } from "@/pages/TaskDrawer";
import { UserDrawer } from "@/pages/UserDrawer";
import { Avatar, Button, Spinner } from "../ui/primitives";
import { ChatDock } from "../chat/ChatDock";
import { CommandPalette } from "./CommandPalette";
import { Backdrop } from "./Backdrop";
import { LanguageMenu } from "./LanguageMenu";
import { menuForPath, NAV } from "./nav";
import { NotificationBell } from "./NotificationBell";
import { ProjectSwitcher } from "./ProjectSwitcher";
function Sidebar({ onNavigate }) {
    const { project, menus } = useProject();
    const me = useAdmin();
    const { data: queues } = useQueueCounts();
    const nav = NAV.filter((n) => allows(menus, n.menu));
    const groups = [...new Set(nav.map((n) => n.group))];
    return (_jsxs("div", { className: "flex h-full flex-col gap-4 p-3", children: [_jsx(ProjectSwitcher, { current: project }), _jsx("nav", { className: "flex-1 overscroll-contain space-y-4 overflow-y-auto", children: groups.map((g) => (_jsxs("div", { children: [_jsx("p", { className: "px-3 pb-1 text-[10px] font-semibold tracking-wider text-muted/80 uppercase", children: t(g) }), nav.filter((n) => n.group === g).map((n) => {
                            const count = n.queue ? (queues?.[n.queue] ?? 0) : 0;
                            return (_jsx(NavLink, { to: `/p/${project.id}/${n.to}`, end: n.to === "", onClick: onNavigate, className: ({ isActive }) => cn("group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition", isActive ? "bg-accent/10 text-accent" : "text-muted hover:bg-surface-2 hover:text-text"), children: ({ isActive }) => (_jsxs(_Fragment, { children: [isActive && _jsx("span", { className: "absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-accent" }), _jsx(n.icon, { className: "size-4 transition-transform group-hover:scale-110" }), _jsx("span", { className: "flex-1", children: t(n.label) }), count > 0 && (_jsx("span", { className: "rounded-full bg-rose-500 px-1.5 py-px text-[10px] font-semibold text-white tabular", children: count > 99 ? "99+" : count }))] })) }, n.to));
                        })] }, g))) }), isSuper(me) && (_jsxs(Link, { to: "/settings/users", onClick: onNavigate, className: "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-muted transition hover:bg-surface-2 hover:text-text", children: [_jsx(ShieldCheck, { className: "size-4" }), t("master.nav.settings")] })), _jsxs("div", { className: "flex items-center gap-2.5 rounded-xl border border-border bg-surface p-2.5", children: [_jsx(Avatar, { name: me.name || me.email, seed: me.uid, size: "sm" }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "truncate text-xs font-semibold", children: me.name || t("shell.admin") }), _jsx("p", { className: "truncate text-[11px] text-muted", children: me.email })] }), _jsx(Button, { variant: "ghost", size: "icon", className: "size-8", title: t("shell.signOut"), onClick: () => signOutAll(), children: _jsx(LogOut, { className: "size-4" }) })] })] }));
}
export function AppShell() {
    const { project, menus } = useProject();
    const { theme, toggle } = useTheme();
    const [mobileNav, setMobileNav] = useState(false);
    const [palette, setPalette] = useState(false);
    const qc = useQueryClient();
    const fetching = useIsFetching({ queryKey: [project.id] });
    const location = useLocation();
    useEffect(() => setMobileNav(false), [location.pathname]);
    // Admin alerts panel chya bhashet; push permission asel tar token taja.
    useEffect(() => {
        registerAdminDevice(project, { language: getLang() }).catch(() => { });
        refreshPush(project);
    }, [project]);
    useEffect(() => {
        const onKey = (e) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
                e.preventDefault();
                setPalette((p) => !p);
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);
    const closePalette = useCallback(() => setPalette(false), []);
    const refresh = () => qc.invalidateQueries({ queryKey: [project.id] });
    return (_jsxs("div", { className: "relative isolate flex min-h-full", style: { ["--accent"]: project.accent }, children: [_jsx(Backdrop, { fixed: true }), _jsx("aside", { className: "sticky top-0 hidden h-dvh w-64 shrink-0 border-r border-border bg-bg/60 backdrop-blur-xl lg:block", children: _jsx(Sidebar, {}) }), mobileNav && (_jsxs("div", { className: "fixed inset-0 z-40 lg:hidden", children: [_jsx("div", { className: "animate-fade absolute inset-0 bg-black/50", onClick: () => setMobileNav(false) }), _jsxs("aside", { className: "animate-slide-in absolute inset-y-0 left-0 w-[min(18rem,calc(100vw-4rem))] border-r border-border bg-bg/90 backdrop-blur-xl", children: [_jsx(Button, { variant: "ghost", size: "icon", className: "absolute top-3 -right-12 bg-surface", onClick: () => setMobileNav(false), children: _jsx(X, { className: "size-4" }) }), _jsx(Sidebar, { onNavigate: () => setMobileNav(false) })] })] })), _jsxs("div", { className: "flex min-w-0 flex-1 flex-col", children: [_jsxs("header", { className: "sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-bg/50 px-4 backdrop-blur-xl sm:px-6", children: [_jsx(Button, { variant: "ghost", size: "icon", className: "lg:hidden", onClick: () => setMobileNav(true), children: _jsx(Menu, { className: "size-5" }) }), _jsxs("button", { onClick: () => setPalette(true), className: "flex h-9 w-full min-w-0 max-w-sm items-center gap-2 rounded-lg border border-border bg-surface px-3 text-sm text-muted transition hover:border-accent/40", children: [_jsx(Search, { className: "size-4" }), _jsx("span", { className: "min-w-0 flex-1 truncate text-left", children: t("shell.search") }), _jsx("kbd", { className: "hidden rounded border border-border px-1.5 text-[10px] sm:inline", children: "\u2318K" })] }), _jsxs("div", { className: "ml-auto flex items-center gap-1", children: [_jsx(LanguageMenu, {}), _jsx(NotificationBell, {}), _jsx(Button, { variant: "ghost", size: "icon", title: t("shell.refresh"), onClick: refresh, children: _jsx(RefreshCw, { className: cn("size-4", fetching > 0 && "animate-spin") }) }), _jsx(Button, { variant: "ghost", size: "icon", title: t("shell.theme"), onClick: toggle, children: theme === "dark" ? _jsx(Sun, { className: "size-4" }) : _jsx(Moon, { className: "size-4" }) })] })] }), _jsx("main", { className: "mx-auto w-full max-w-[1400px] flex-1 px-4 pt-6 pb-[calc(1.5rem+var(--dock-space,0px))] sm:px-6 lg:px-8", children: _jsx(Suspense, { fallback: _jsx("div", { className: "flex h-64 items-center justify-center", children: _jsx(Spinner, {}) }), children: _jsx("div", { className: "animate-rise", children: allows(menus, menuForPath(location.pathname)) ? (_jsx(Outlet, {})) : (_jsx(Navigate, { to: `/p/${project.id}/${NAV.find((n) => allows(menus, n.menu))?.to ?? ""}`, replace: true })) }, location.pathname) }) })] }), _jsx(CommandPalette, { open: palette, onClose: closePalette }), _jsx(UserDrawer, {}), _jsx(TaskDrawer, {}), _jsx(ChatDock, {})] }));
}
