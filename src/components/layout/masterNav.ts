import type { ComponentType } from "react";

import { SarviNavIcon } from "@/components/BrandLogos";
import {
  BadgeIndianRupee,
  BriefcaseBusiness,
  Handshake,
  Cloud,
  Headset,
  Radar,
  Building2,
  CalendarClock,
  CreditCard,
  FileText,
  FolderOpen,
  History,
  Home,
  Landmark,
  LayoutDashboard,
  PieChart,
  Scale,
  Megaphone,
  Newspaper,
  PlugZap,
  ReceiptText,
  Settings,
  Share2,
  SlidersHorizontal,
  Ticket,
  Folders,
  UserRound,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";

import type { ModuleKey } from "@/context/session";
import type { MsgKey } from "@/i18n";

/** A tab under a menu item (Tickets → Client | Dev, Finance → Billing | …). */
export interface NavTab {
  to: string;
  label: MsgKey;
  /** Small icon shown in the section tab. */
  icon?: LucideIcon | ComponentType<{ className?: string }>;
  /** Fakt super admin la. */
  superOnly?: boolean;
  /** Master only (Project Access). */
  masterOnly?: boolean;
  /** Ya module cha "view" asel tar disto (Module Access). */
  module?: ModuleKey;
  /** Other path prefixes that keep this tab selected (defaults to `to`). */
  match?: string[];
  /** Only this exact path is active. */
  end?: boolean;
  /** Second tab row, shown while inside this tab (Registry pages). */
  children?: NavTab[];
}

export interface MasterNavItem {
  to: string;
  label: MsgKey;
  icon: LucideIcon | ComponentType<{ className?: string }>;
  superOnly?: boolean;
  /** Visible with Sarvi access (Master, or given by Master). */
  sarviOnly?: boolean;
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
  { to: "/ceo", label: "master.nav.ceo", icon: SarviNavIcon, sarviOnly: true },
  {
    to: "/projects",
    label: "master.nav.projects",
    icon: Folders,
    match: ["/projects", "/registry"],
    tabs: [
      { to: "/projects", label: "master.nav.projects", icon: Folders },
      {
        to: "/registry",
        label: "master.nav.registry",
        icon: Radar,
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
    to: "/dev-tickets",
    label: "master.nav.tickets",
    icon: Ticket,
    anyModule: ["clientTickets", "devTickets"],
    match: ["/client-tickets", "/dev-tickets"],
    // Dev Tickets first and default; Client Tickets second.
    tabs: [
      { to: "/dev-tickets", label: "master.nav.devTickets", icon: Wrench, module: "devTickets" },
      { to: "/client-tickets", label: "master.nav.clientTickets", icon: Headset, module: "clientTickets" },
    ],
  },
  {
    to: "/billing",
    label: "master.nav.finance",
    icon: Wallet,
    superOnly: true,
    match: ["/billing", "/invoicing", "/receipts", "/accounts", "/services"],
    tabs: [
      { to: "/billing", label: "master.nav.billing", icon: CreditCard, superOnly: true },
      { to: "/invoicing", label: "master.nav.invoicing", icon: FileText, superOnly: true },
      { to: "/receipts", label: "master.nav.receipts", icon: ReceiptText, superOnly: true },
      { to: "/accounts", label: "master.nav.accounts", icon: Landmark, superOnly: true },
      { to: "/services", label: "master.nav.services", icon: BriefcaseBusiness, superOnly: true },
    ],
  },
  // SarvDrive — company document drive. Visible with View on the Drive module (Module Access); super admin always.
  { to: "/drive", label: "master.nav.drive", icon: Cloud, anyModule: ["drive"], match: ["/drive"] },
  // Marketing (phase 1: screens + settings only, no real posting).
  {
    to: "/marketing/posts",
    label: "master.nav.marketing",
    icon: Megaphone,
    superOnly: true,
    match: ["/marketing"],
    tabs: [
      { to: "/marketing/posts", label: "mkt.nav.posts", icon: Newspaper },
      { to: "/marketing/accounts", label: "mkt.nav.accounts", icon: Share2 },
      { to: "/marketing/settings", label: "mkt.nav.settings", icon: Settings },
    ],
  },
  // Confidential — fakt super admin (server `corp*` callables pan `requireSuper`).
  // Founder Hub (was "Company"). Every existing /corporate/* page that has a UI is a tab here. Share Capital,
  // Assets & IP and Related Parties still open at /corporate/<section> but are not in the menu (not in FH-01).
  {
    to: "/corporate",
    label: "master.nav.founderHub",
    icon: BriefcaseBusiness,
    // Visible to super admin, or to a user who has View on Company Profile and/or Directors (Module Access → Company).
    anyModule: ["companyProfile", "directors"],
    match: ["/corporate"],
    tabs: [
      { to: "/corporate", label: "corp.nav.dashboard", icon: LayoutDashboard, superOnly: true, end: true },
      { to: "/corporate/company", label: "corp.s.company", icon: Building2, module: "companyProfile" },
      { to: "/corporate/directors", label: "corp.s.directors", icon: UserRound, module: "directors" },
      { to: "/corporate/shareholders", label: "corp.s.shareholders", icon: PieChart, superOnly: true },
      { to: "/corporate/investors", label: "corp.s.investors", icon: BadgeIndianRupee, superOnly: true },
      { to: "/corporate/techAssociates", label: "corp.s.techAssociates", icon: Handshake, superOnly: true },
      { to: "/corporate/compliance", label: "corp.s.compliance", icon: Scale, superOnly: true },
      { to: "/corporate/documents", label: "corp.s.documents", icon: FolderOpen, superOnly: true },
      { to: "/corporate/meetings", label: "corp.s.meetings", icon: CalendarClock, superOnly: true },
      { to: "/corporate/audit", label: "corp.audit.title", icon: History, superOnly: true },
    ],
  },
  {
    to: "/settings/general",
    label: "master.nav.settings",
    icon: Settings,
    superOnly: true,
    match: ["/settings"],
    // One Settings area, module wise. Tickets and Finance have no settings in the app yet, so they have no tab.
    tabs: [
      { to: "/settings/general", label: "master.nav.general", icon: SlidersHorizontal },
      // DEV-000268: company details moved to Founder Hub → Company Profile (one page).
      {
        to: "/settings/users",
        label: "master.nav.usersAccess",
        icon: Users,
        match: ["/settings/users", "/settings/roles", "/settings/access", "/settings/project-access"],
        // Users, Roles, Module Access and Project Access stay under one tab (Registry-style second row).
        children: [
          { to: "/settings/users", label: "master.nav.users" },
          { to: "/settings/roles", label: "master.nav.roles" },
          { to: "/settings/access", label: "master.nav.access" },
          { to: "/settings/project-access", label: "master.nav.projectAccess", masterOnly: true },
        ],
      },
      { to: "/settings/sarvi", label: "master.nav.ceo", icon: SarviNavIcon, masterOnly: true },
      { to: "/settings/marketing", label: "master.nav.marketing", icon: Megaphone },
      { to: "/settings/integrations", label: "master.nav.integrations", icon: PlugZap, masterOnly: true },
    ],
  },
];

/** Pages that are reached from header icons (no menu item) — used for the page title only. */
export const HEADER_PAGES: { to: string; label: MsgKey }[] = [
  { to: "/chat", label: "master.nav.chat" },
  { to: "/notifications", label: "master.nav.notifications" },
  { to: "/ceo/learned", label: "master.nav.ceo" },
];
