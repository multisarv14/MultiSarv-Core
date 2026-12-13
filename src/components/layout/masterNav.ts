import {
  Bot,
  Briefcase,
  Home,
  Megaphone,
  Settings,
  Ticket,
  FolderKanban,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import type { ModuleKey } from "@/context/session";
import type { MsgKey } from "@/i18n";

/** A tab under a menu item (Tickets → Client | Dev, Finance → Billing | …). */
export interface NavTab {
  to: string;
  label: MsgKey;
  /** Fakt super admin la. */
  superOnly?: boolean;
  /** Ya module cha "view" asel tar disto (Module Access). */
  module?: ModuleKey;
  /** Only this exact path is active. */
  end?: boolean;
  /** Second tab row, shown while inside this tab (Registry pages). */
  children?: NavTab[];
}

export interface MasterNavItem {
  to: string;
  label: MsgKey;
  icon: LucideIcon;
  superOnly?: boolean;
  /** Visible when the user can view ANY of these modules (Tickets: client or dev). */
  anyModule?: ModuleKey[];
  /** Path prefixes that keep this item highlighted. Defaults to `to`. */
  match?: string[];
  /** Tabs shown at the top of every page of this item. The menu link opens the first tab the user may see. */
  tabs?: NavTab[];
}

/**
 * Master panel menu — ONE flat list, same order as the mobile app:
 * Home, Sarvi, Projects, Tickets, Finance, Marketing, Company, Settings.
 * Chat and Notifications live as icons in the header. Permissions are unchanged (same flags as before).
 */
export const MASTER_NAV: MasterNavItem[] = [
  { to: "/", label: "master.nav.home", icon: Home },
  { to: "/ceo", label: "master.nav.ceo", icon: Bot, superOnly: true },
  {
    to: "/projects",
    label: "master.nav.projects",
    icon: FolderKanban,
    match: ["/projects", "/registry"],
    tabs: [
      { to: "/projects", label: "master.nav.projects" },
      {
        to: "/registry",
        label: "master.nav.registry",
        module: "projectRegistry",
        children: [
          { to: "/registry", label: "reg.nav.dashboard", end: true },
          { to: "/registry/projects", label: "reg.nav.projects" },
          { to: "/registry/pending", label: "reg.nav.pending" },
          { to: "/registry/report", label: "reg.nav.report" },
          { to: "/registry/integrations", label: "reg.nav.integrations" },
          { to: "/registry/history", label: "reg.nav.history" },
        ],
      },
    ],
  },
  {
    to: "/client-tickets",
    label: "master.nav.tickets",
    icon: Ticket,
    anyModule: ["clientTickets", "devTickets"],
    match: ["/client-tickets", "/dev-tickets"],
    tabs: [
      { to: "/client-tickets", label: "master.nav.clientTickets", module: "clientTickets" },
      { to: "/dev-tickets", label: "master.nav.devTickets", module: "devTickets" },
    ],
  },
  {
    to: "/billing",
    label: "master.nav.finance",
    icon: Wallet,
    superOnly: true,
    match: ["/billing", "/invoicing", "/receipts", "/accounts"],
    tabs: [
      { to: "/billing", label: "master.nav.billing", superOnly: true },
      { to: "/invoicing", label: "master.nav.invoicing", superOnly: true },
      { to: "/receipts", label: "master.nav.receipts", superOnly: true },
      { to: "/accounts", label: "master.nav.accounts", superOnly: true },
    ],
  },
  // Marketing (phase 1: screens + settings only, no real posting).
  {
    to: "/marketing/posts",
    label: "master.nav.marketing",
    icon: Megaphone,
    superOnly: true,
    match: ["/marketing"],
    tabs: [
      { to: "/marketing/posts", label: "mkt.nav.posts" },
      { to: "/marketing/accounts", label: "mkt.nav.accounts" },
      { to: "/marketing/settings", label: "mkt.nav.settings" },
    ],
  },
  // Confidential — fakt super admin (server `corp*` callables pan `requireSuper`).
  // New company with 2 directors: only Company Profile + Directors are shown. The other Corporate pages
  // (Overview, Shareholders, Capital, Investors, Documents, Meetings, Compliance, Assets, Related Parties)
  // still exist at /corporate/<section>; add a tab here to turn one on again.
  {
    to: "/corporate/company",
    label: "master.nav.companyGroup",
    icon: Briefcase,
    superOnly: true,
    match: ["/corporate"],
    tabs: [
      { to: "/corporate/company", label: "corp.s.company" },
      { to: "/corporate/directors", label: "corp.s.directors" },
    ],
  },
  {
    to: "/settings/users",
    label: "master.nav.settings",
    icon: Settings,
    superOnly: true,
    match: ["/settings"],
    tabs: [
      { to: "/settings/users", label: "master.nav.users" },
      { to: "/settings/roles", label: "master.nav.roles" },
      { to: "/settings/access", label: "master.nav.access" },
      { to: "/settings/company", label: "master.nav.brand" },
    ],
  },
];

/** Pages that are reached from header icons (no menu item) — used for the page title only. */
export const HEADER_PAGES: { to: string; label: MsgKey }[] = [
  { to: "/chat", label: "master.nav.chat" },
  { to: "/notifications", label: "master.nav.notifications" },
  { to: "/ceo/learned", label: "master.nav.ceo" },
];
