import { LogOut, Menu, Moon, Sun, X } from "lucide-react";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";

import { useCompany } from "@/context/company";
import { canModule, isSuper, signOutAll, useAdmin, useCanTest, type AdminProfile } from "@/context/session";
import { TestModeSwitch } from "./TestMode";
import { useTheme } from "@/context/theme";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";
import { MessagesButton } from "../chat/MessagesButton";
import { Backdrop } from "./Backdrop";

import { Avatar, Button, Spinner } from "../ui/primitives";
import { ChatDock } from "../chat/lazy";
import { CallLayer } from "../chat/lazy";
import { CoreNotificationBell } from "./CoreNotificationBell";
import { LanguageMenu } from "./LanguageMenu";
import { HEADER_PAGES, MASTER_NAV, type MasterNavItem, type NavTab } from "./masterNav";
import { HeaderTitle, matchNav, TitleSlotProvider } from "./PageTitle";

/** Page title lookup: menu items, their tabs / sub-tabs, and the header-icon pages. */
const FLAT_NAV = [
  ...MASTER_NAV.flatMap((n) => [n, ...(n.tabs ?? []).flatMap((tab) => [tab, ...(tab.children ?? [])])]),
  ...HEADER_PAGES,
];

/** Same permission rule as before: super-only / module "view" / any of several modules. */
const allowed = (me: AdminProfile, x: { superOnly?: boolean; module?: NavTab["module"]; anyModule?: MasterNavItem["anyModule"] }) =>
  x.anyModule ? x.anyModule.some((m) => canModule(me, m, "view")) : x.module ? canModule(me, x.module, "view") : !x.superOnly || isSuper(me);

const under = (path: string, to: string) => (to === "/" ? path === "/" : path === to || path.startsWith(to + "/"));
const itemActive = (item: MasterNavItem, path: string) => (item.to === "/" ? path === "/" : (item.match ?? [item.to]).some((m) => under(path, m)));

const linkCls = (active: boolean) =>
  cn(
    "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
    active ? "bg-accent/10 text-accent" : "text-muted hover:bg-surface-2 hover:text-text",
  );

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const me = useAdmin();
  const company = useCompany();
  const { pathname } = useLocation();
  const nav = MASTER_NAV.filter((n) => allowed(me, n));
  const brand = company?.name || "MultiSarv Core";

  return (
    <div className="flex h-full flex-col gap-4 p-3">
      <div className="flex items-center gap-2.5 px-2 pt-1">
        {company?.logo ? (
          <img src={company.logo} alt="" className="size-9 rounded-lg bg-surface object-contain" />
        ) : (
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-9" />
        )}
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold tracking-tight">{brand}</p>
          <p className="truncate text-[11px] text-muted">{t("master.tagline")}</p>
        </div>
      </div>

      <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain">
        {nav.map((n) => {
          const active = itemActive(n, pathname);
          // Open the first tab this user is allowed to see.
          const target = n.tabs?.find((tab) => allowed(me, tab))?.to ?? n.to;
          return (
            <NavLink key={n.to} to={target} onClick={onNavigate} className={linkCls(active)} aria-current={active ? "page" : undefined}>
              {active && <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-accent" />}
              <n.icon className="size-4 transition-transform group-hover:scale-110" />
              <span className="flex-1">{t(n.label)}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}

/** Tabs of the current menu item (and a second row for sub-pages, e.g. Registry). Hidden when there is only one tab. */
function TabBar() {
  const me = useAdmin();
  const { pathname } = useLocation();
  const item = MASTER_NAV.find((n) => n.tabs && allowed(me, n) && itemActive(n, pathname));
  const tabs = useMemo(() => (item?.tabs ?? []).filter((tab) => allowed(me, tab)), [item, me]);
  if (!item || tabs.length < 2) return null;
  const current = tabs.find((tab) => under(pathname, tab.to));
  const row = (list: NavTab[], small?: boolean) => (
    <div className={cn("table-scroll -mx-1 flex gap-1 overflow-x-auto px-1", small ? "mt-2" : "")} role="tablist">
      {list.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end={tab.end}
          className={({ isActive }) =>
            cn(
              "shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition",
              small ? "text-xs" : "",
              isActive ? "bg-accent/10 text-accent" : "text-muted hover:bg-surface-2 hover:text-text",
            )
          }
        >
          {t(tab.label)}
        </NavLink>
      ))}
    </div>
  );
  return (
    <div className="mb-5 border-b border-border pb-2">
      {/* The parent tab (e.g. Registry) stays highlighted on all of its sub-pages. */}
      <div className="table-scroll -mx-1 flex gap-1 overflow-x-auto px-1" role="tablist">
        {tabs.map((tab) => {
          const on = tab === current;
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              className={cn(
                "shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition",
                on ? "bg-accent/10 text-accent" : "text-muted hover:bg-surface-2 hover:text-text",
              )}
            >
              {t(tab.label)}
            </NavLink>
          );
        })}
      </div>
      {current?.children && row(current.children, true)}
    </div>
  );
}

/** Top-right profile menu: name, Test mode switch (super admin / developer) and Sign out. */
function ProfileMenu() {
  const me = useAdmin();
  const canTest = useCanTest(me);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={t("master.profile")} title={t("master.profile")} className="ml-1 rounded-full ring-accent/40 transition hover:ring-2">
        <Avatar name={me.name || me.email} seed={me.uid} size="sm" />
      </button>
      {open && (
        <div className="animate-pop absolute top-full right-0 z-40 mt-2 w-[min(18rem,calc(100vw-2rem))] space-y-3 rounded-xl border border-border bg-surface p-3 shadow-pop">
          <div className="flex items-center gap-2.5">
            <Avatar name={me.name || me.email} seed={me.uid} size="sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{me.name || t("shell.admin")}</p>
              <p className="truncate text-xs text-muted">{me.email}</p>
            </div>
          </div>
          {canTest && <TestModeSwitch />}
          <Button variant="secondary" className="w-full" icon={<LogOut className="size-4" />} onClick={() => signOutAll()}>
            {t("shell.signOut")}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Master panel layout — project shell (AppShell) sarkhach, pan Multisarv level che menus. */
export function MasterShell() {
  const company = useCompany();
  const { theme, toggle } = useTheme();
  const [mobileNav, setMobileNav] = useState(false);
  const location = useLocation();
  const pageLabel = matchNav(FLAT_NAV, location.pathname)?.label;

  useEffect(() => setMobileNav(false), [location.pathname]);

  return (
    <TitleSlotProvider>
      <div className="relative isolate flex min-h-full">
        <Backdrop fixed />
        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 border-r border-border bg-bg/60 backdrop-blur-xl lg:block">
          <Sidebar />
        </aside>

        {mobileNav && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div className="animate-fade absolute inset-0 bg-black/50" onClick={() => setMobileNav(false)} />
            <aside className="animate-slide-in absolute inset-y-0 left-0 w-[min(18rem,calc(100vw-4rem))] border-r border-border bg-bg/90 backdrop-blur-xl">
              <Button variant="ghost" size="icon" className="absolute top-3 -right-12 bg-surface" onClick={() => setMobileNav(false)}>
                <X className="size-4" />
              </Button>
              <Sidebar onNavigate={() => setMobileNav(false)} />
            </aside>
          </div>
        )}

        <div className="relative flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-border bg-bg/50 px-4 backdrop-blur-xl sm:px-6">
            <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobileNav(true)}>
              <Menu className="size-5" />
            </Button>
            <HeaderTitle fallback={pageLabel ? t(pageLabel) : company?.name || "MultiSarv Core"} />
            <div className="ml-auto flex shrink-0 items-center gap-1">
              <MessagesButton />
              <CoreNotificationBell />
              <LanguageMenu />
              <Button variant="ghost" size="icon" title={t("shell.theme")} onClick={toggle}>
                {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
              </Button>
              <ProfileMenu />
            </div>
          </header>

          <main className="mx-auto w-full max-w-[1400px] min-w-0 flex-1 px-4 pt-6 pb-[calc(1.5rem+var(--dock-space,0px))] sm:px-6 lg:px-8">
            <TabBar />
            <Suspense
              fallback={
                <div className="flex h-64 items-center justify-center">
                  <Spinner />
                </div>
              }
            >
              <div key={location.pathname} className="animate-rise">
                <Outlet />
              </div>
            </Suspense>
          </main>
        </div>
        <ChatDock />
        <CallLayer />
      </div>
    </TitleSlotProvider>
  );
}
