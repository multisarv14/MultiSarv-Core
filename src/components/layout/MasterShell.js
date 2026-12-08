import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ChevronDown, LogOut, Menu, Moon, Sun, X } from "lucide-react";
import { Suspense, useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useCompany } from "@/context/company";
import { canModule, isSuper, signOutAll, useAdmin } from "@/context/session";
import { TestModeSwitch } from "./TestMode";
import { useTheme } from "@/context/theme";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";
import { Avatar, Badge, Button, Spinner } from "../ui/primitives";
import { ChatDock } from "../chat/ChatDock";
import { CallLayer } from "../chat/calls";
import { Backdrop } from "./Backdrop";
import { CoreNotificationBell } from "./CoreNotificationBell";
import { LanguageMenu } from "./LanguageMenu";
import { MASTER_NAV } from "./masterNav";
const linkCls = (active) => cn("group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition", active ? "bg-accent/10 text-accent" : "text-muted hover:bg-surface-2 hover:text-text");
function Item({ item, onNavigate }) {
    return (_jsx(NavLink, { to: item.to, end: item.to === "/" || item.end, onClick: onNavigate, className: ({ isActive }) => linkCls(isActive), children: ({ isActive }) => (_jsxs(_Fragment, { children: [isActive && _jsx("span", { className: "absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-accent" }), _jsx(item.icon, { className: "size-4 transition-transform group-hover:scale-110" }), _jsx("span", { className: "flex-1", children: t(item.label) })] })) }));
}
/** Submenu (Corporate Affairs, Settings) — ekaveli ekach ughda; konta te Sidebar tharavto. */
function Group({ item, open, onToggle, onNavigate }) {
    const { pathname } = useLocation();
    const inside = pathname.startsWith(item.to);
    return (_jsxs("div", { children: [_jsxs("button", { type: "button", onClick: onToggle, "aria-expanded": open, className: cn(linkCls(false), "w-full", inside && "text-text"), children: [_jsx(item.icon, { className: "size-4 transition-transform group-hover:scale-110" }), _jsx("span", { className: "flex-1 text-left", children: t(item.label) }), _jsx(ChevronDown, { className: cn("size-4 transition-transform duration-200", open && "rotate-180") })] }), _jsx("div", { className: cn("grid transition-all duration-200", open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"), children: _jsx("div", { className: "overflow-hidden", inert: !open, children: _jsx("div", { className: "mt-0.5 ml-5 space-y-0.5 border-l border-border pl-2", children: item.children.map((c) => (_jsx(Item, { item: c, onNavigate: onNavigate }, c.to))) }) }) })] }));
}
function Sidebar({ onNavigate }) {
    const me = useAdmin();
    const company = useCompany();
    const nav = MASTER_NAV.filter((n) => (n.module ? canModule(me, n.module, "view") : !n.superOnly || isSuper(me)));
    const brand = company?.name || "Multisarv";
    const { pathname } = useLocation();
    const activeGroup = nav.find((n) => n.children && pathname.startsWith(n.to))?.to ?? null;
    const [openGroup, setOpenGroup] = useState(activeGroup);
    // Dusrya group chya page var gela ki toch ughda (baki band).
    useEffect(() => {
        if (activeGroup)
            setOpenGroup(activeGroup);
    }, [activeGroup]);
    // Active link disat nasel tar tyaparyant scroll (scroll position itar veli tasach rahto).
    const navRef = useRef(null);
    useEffect(() => {
        const id = setTimeout(() => navRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" }), 220);
        return () => clearTimeout(id);
    }, [pathname]);
    return (_jsxs("div", { className: "flex h-full flex-col gap-4 p-3", children: [_jsxs("div", { className: "flex items-center gap-2.5 px-2 pt-1", children: [company?.logo ? (_jsx("img", { src: company.logo, alt: "", className: "size-9 rounded-lg bg-surface object-contain" })) : (_jsx("img", { src: `${import.meta.env.BASE_URL}favicon.svg`, alt: "", className: "size-9" })), _jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "truncate text-sm font-semibold tracking-tight", children: brand }), _jsx("p", { className: "truncate text-[11px] text-muted", children: t("master.tagline") })] })] }), _jsx("nav", { ref: navRef, className: "min-h-0 flex-1 overscroll-contain space-y-0.5 overflow-y-auto scroll-smooth", children: nav.map((n) => n.children ? (_jsx(Group, { item: n, open: openGroup === n.to, onToggle: () => setOpenGroup((g) => (g === n.to ? null : n.to)), onNavigate: onNavigate }, n.to)) : (_jsx(Item, { item: n, onNavigate: onNavigate }, n.to))) }), isSuper(me) && (_jsx("div", { className: "shrink-0", children: _jsx(TestModeSwitch, {}) })), _jsxs("div", { className: "flex shrink-0 items-center gap-2.5 rounded-xl border border-border bg-surface p-2.5", children: [_jsx(Avatar, { name: me.name || me.email, seed: me.uid, size: "sm" }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "truncate text-xs font-semibold", children: me.name || t("shell.admin") }), _jsx("p", { className: "truncate text-[11px] text-muted", children: me.email })] }), _jsx(Button, { variant: "ghost", size: "icon", className: "size-8", title: t("shell.signOut"), onClick: () => signOutAll(), children: _jsx(LogOut, { className: "size-4" }) })] })] }));
}
/** Master panel layout — project shell (AppShell) sarkhach, pan Multisarv level che menus. */
export function MasterShell() {
    const me = useAdmin();
    const { theme, toggle } = useTheme();
    const [mobileNav, setMobileNav] = useState(false);
    const location = useLocation();
    useEffect(() => setMobileNav(false), [location.pathname]);
    return (_jsxs("div", { className: "relative isolate flex min-h-full", children: [_jsx(Backdrop, { fixed: true }), _jsx("aside", { className: "sticky top-0 hidden h-dvh w-64 shrink-0 border-r border-border bg-bg/60 backdrop-blur-xl lg:block", children: _jsx(Sidebar, {}) }), mobileNav && (_jsxs("div", { className: "fixed inset-0 z-40 lg:hidden", children: [_jsx("div", { className: "animate-fade absolute inset-0 bg-black/50", onClick: () => setMobileNav(false) }), _jsxs("aside", { className: "animate-slide-in absolute inset-y-0 left-0 w-[min(18rem,calc(100vw-4rem))] border-r border-border bg-bg/90 backdrop-blur-xl", children: [_jsx(Button, { variant: "ghost", size: "icon", className: "absolute top-3 -right-12 bg-surface", onClick: () => setMobileNav(false), children: _jsx(X, { className: "size-4" }) }), _jsx(Sidebar, { onNavigate: () => setMobileNav(false) })] })] })), _jsxs("div", { className: "relative flex min-w-0 flex-1 flex-col", children: [_jsxs("header", { className: "sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-bg/50 px-4 backdrop-blur-xl sm:px-6", children: [_jsx(Button, { variant: "ghost", size: "icon", className: "lg:hidden", onClick: () => setMobileNav(true), children: _jsx(Menu, { className: "size-5" }) }), isSuper(me) && (_jsx(Badge, { tone: "violet", className: "hidden sm:inline-flex", children: t("access.role.superAdmin") })), _jsxs("div", { className: "ml-auto flex items-center gap-1", children: [_jsx(LanguageMenu, {}), _jsx(CoreNotificationBell, {}), _jsx(Button, { variant: "ghost", size: "icon", title: t("shell.theme"), onClick: toggle, children: theme === "dark" ? _jsx(Sun, { className: "size-4" }) : _jsx(Moon, { className: "size-4" }) })] })] }), _jsx("main", { className: "mx-auto w-full max-w-[1400px] flex-1 px-4 pt-6 pb-[calc(1.5rem+var(--dock-space,0px))] sm:px-6 lg:px-8", children: _jsx(Suspense, { fallback: _jsx("div", { className: "flex h-64 items-center justify-center", children: _jsx(Spinner, {}) }), children: _jsx("div", { className: "animate-rise", children: _jsx(Outlet, {}) }, location.pathname) }) })] }), _jsx(ChatDock, {}), _jsx(CallLayer, {})] }));
}
