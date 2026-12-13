import {
  BellRing,
  Bot,
  Briefcase,
  Building2,
  CalendarCheck,
  ChartPie,
  Copyright,
  FolderLock,
  Gavel,
  HandCoins,
  Landmark,
  Megaphone,
  Newspaper,
  Share2,
  SlidersHorizontal,
  LayoutGrid,
  Network,
  UserCog,
  Tag,
  CreditCard,
  FileText,
  FolderKanban,
  GitPullRequestArrow,
  History,
  PlugZap,
  Table2,
  Radar,
  KeyRound,
  LayoutDashboard,
  MessagesSquare,
  Receipt,
  Settings,
  Ticket,
  Users,
  Wrench,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import type { ModuleKey } from "@/context/session";
import type { MsgKey } from "@/i18n";

export interface MasterNavItem {
  to: string;
  label: MsgKey;
  /** Small second line under the label (optional). */
  sublabel?: MsgKey;
  icon: LucideIcon;
  /** Fakt super admin la. */
  superOnly?: boolean;
  /** Ya module cha "view" asel tar disto (Module Access). */
  module?: ModuleKey;
  /** Fakt ha exact path asel tarach active (group cha "Overview"). */
  end?: boolean;
  /** Not shown in the menu (page and data stay; remove the flag to turn it on again). */
  hidden?: boolean;
  children?: MasterNavItem[];
}

/** Master panel (projects chya baher) — Dashboard, Projects, finance, Settings. */
export const MASTER_NAV: MasterNavItem[] = [
  { to: "/", label: "master.nav.dashboard", icon: LayoutDashboard },
  { to: "/projects", label: "master.nav.projects", icon: FolderKanban },
  { to: "/billing", label: "master.nav.billing", icon: CreditCard, superOnly: true },
  { to: "/invoicing", label: "master.nav.invoicing", icon: FileText, superOnly: true },
  { to: "/receipts", label: "master.nav.receipts", icon: Receipt, superOnly: true },
  { to: "/accounts", label: "master.nav.accounts", icon: Wallet, superOnly: true },
  { to: "/client-tickets", label: "master.nav.clientTickets", icon: Ticket, module: "clientTickets" },
  { to: "/dev-tickets", label: "master.nav.devTickets", icon: Wrench, module: "devTickets" },
  // Technical chitra (GCP / Firebase / GitHub / Stores) — Module Access "projectRegistry".
  {
    to: "/registry",
    label: "master.nav.registry",
    icon: Radar,
    module: "projectRegistry",
    children: [
      { to: "/registry", label: "reg.nav.dashboard", icon: LayoutDashboard, end: true },
      { to: "/registry/projects", label: "reg.nav.projects", icon: FolderKanban },
      { to: "/registry/pending", label: "reg.nav.pending", icon: GitPullRequestArrow },
      { to: "/registry/report", label: "reg.nav.report", icon: Table2 },
      { to: "/registry/integrations", label: "reg.nav.integrations", icon: PlugZap },
      { to: "/registry/history", label: "reg.nav.history", icon: History },
    ],
  },
  // Sagle Core Users (project users core madhe nastat).
  { to: "/chat", label: "master.nav.chat", icon: MessagesSquare },
  { to: "/notifications", label: "master.nav.notifications", icon: BellRing, superOnly: true },
  { to: "/ceo", label: "master.nav.ceo", sublabel: "master.nav.ceo.sub", icon: Bot, superOnly: true },
  // Marketing (phase 1: screens + settings only, no real posting).
  {
    to: "/marketing",
    label: "master.nav.marketing",
    icon: Megaphone,
    superOnly: true,
    children: [
      { to: "/marketing/accounts", label: "mkt.nav.accounts", icon: Share2 },
      { to: "/marketing/settings", label: "mkt.nav.settings", icon: SlidersHorizontal },
      { to: "/marketing/posts", label: "mkt.nav.posts", icon: Newspaper },
    ],
  },
  // Confidential — fakt super admin (server `corp*` callables pan `requireSuper`).
  {
    to: "/corporate",
    label: "master.nav.corporate",
    icon: Briefcase,
    superOnly: true,
    children: [
      // New company, 2 directors: only Company Profile + Directors are shown. Others are hidden (not deleted) — drop `hidden` to turn on.
      { to: "/corporate", label: "corp.nav.overview", icon: LayoutGrid, end: true, hidden: true },
      { to: "/corporate/company", label: "corp.s.company", icon: Building2 },
      { to: "/corporate/directors", label: "corp.s.directors", icon: UserCog },
      { to: "/corporate/shareholders", label: "corp.s.shareholders", icon: ChartPie, hidden: true },
      { to: "/corporate/capital", label: "corp.s.capital", icon: Landmark, hidden: true },
      { to: "/corporate/investors", label: "corp.s.investors", icon: HandCoins, hidden: true },
      { to: "/corporate/documents", label: "corp.s.documents", icon: FolderLock, hidden: true },
      { to: "/corporate/meetings", label: "corp.s.meetings", icon: Gavel, hidden: true },
      { to: "/corporate/compliance", label: "corp.s.compliance", icon: CalendarCheck, hidden: true },
      { to: "/corporate/assets", label: "corp.s.assets", icon: Copyright, hidden: true },
      { to: "/corporate/relatedParties", label: "corp.s.relatedParties", icon: Network, hidden: true },
    ],
  },
  {
    to: "/settings",
    label: "master.nav.settings",
    icon: Settings,
    superOnly: true,
    children: [
      { to: "/settings/company", label: "master.nav.company", icon: Building2 },
      { to: "/settings/users", label: "master.nav.users", icon: Users },
      { to: "/settings/roles", label: "master.nav.roles", icon: Tag },
      { to: "/settings/access", label: "master.nav.access", icon: KeyRound },
    ],
  },
];
