import { BadgeCheck, Banknote, Building2, Store, CircleArrowUp, BadgeIndianRupee, IdCard, BellRing, DoorOpen, FileText, Megaphone, MessageSquareWarning, PhoneCall, Wallet, LayoutDashboard, LayoutGrid, ListChecks, ReceiptText, Scale, Users, } from "lucide-react";
import { templateOf } from "@/config/projects";
/** Sagle projects sathi same pages (structure ekach). */
export const NAV = [
    { to: "", menu: "dashboard", label: "nav.dashboard", icon: LayoutDashboard, group: "nav.group.overview" },
    { to: "users", menu: "users", label: "nav.users", icon: Users, group: "nav.group.operations" },
    { to: "kyc", menu: "kyc", label: "nav.kyc", icon: BadgeCheck, queue: "kyc", group: "nav.group.operations" },
    { to: "tasks", menu: "tasks", label: "nav.tasks", icon: ListChecks, group: "nav.group.operations" },
    { to: "disputes", menu: "disputes", label: "nav.disputes", icon: Scale, queue: "disputes", group: "nav.group.operations" },
    { to: "payouts", menu: "payouts", label: "nav.payouts", icon: Banknote, queue: "payouts", group: "nav.group.finance" },
    { to: "ledger", menu: "ledger", label: "nav.ledger", icon: ReceiptText, group: "nav.group.finance" },
    { to: "notifications", menu: "notifications", label: "nav.notifications", icon: BellRing, group: "nav.group.engage" },
    { to: "catalog", menu: "catalog", label: "nav.catalog", icon: LayoutGrid, group: "nav.group.catalog" },
];
export const MENU_KEYS = NAV.map((n) => n.menu);
/** SocietySarv sarkhe projects (`/s/:projectId/...`). */
export const SOCIETY_NAV = [
    { to: "", menu: "dashboard", label: "nav.dashboard", icon: LayoutDashboard, group: "nav.group.overview" },
    { to: "residents", menu: "residents", label: "soc.nav.residents", icon: Users, group: "soc.nav.group.members" },
    { to: "complaints", menu: "complaints", label: "soc.nav.complaints", icon: MessageSquareWarning, group: "soc.nav.group.members" },
    { to: "visitors", menu: "visitors", label: "soc.nav.visitors", icon: DoorOpen, group: "soc.nav.group.members" },
    { to: "bills", menu: "bills", label: "soc.nav.bills", icon: FileText, group: "nav.group.finance" },
    { to: "finance", menu: "finance", label: "soc.nav.finance", icon: Wallet, group: "nav.group.finance" },
    { to: "notices", menu: "notices", label: "soc.nav.notices", icon: Megaphone, group: "nav.group.engage" },
    { to: "contacts", menu: "contacts", label: "soc.nav.contacts", icon: PhoneCall, group: "nav.group.engage" },
    { to: "roles", menu: "roles", label: "soc.nav.roles", icon: IdCard, group: "soc.nav.group.admin" },
    { to: "subscription", menu: "subscriptions", label: "soc.nav.subscription", icon: BadgeIndianRupee, group: "soc.nav.group.admin" },
];
/** EverMind sarkhe projects (`/e/:projectId/...`). */
export const EVERMIND_NAV = [
    { to: "", menu: "dashboard", label: "nav.dashboard", icon: LayoutDashboard, group: "nav.group.overview" },
    { to: "companies", menu: "companies", label: "em.nav.companies", icon: Building2, group: "nav.group.operations" },
    { to: "users", menu: "users", label: "nav.users", icon: Users, group: "nav.group.operations" },
    { to: "upgrades", menu: "upgrades", label: "em.nav.upgrades", icon: CircleArrowUp, group: "nav.group.finance" },
];
/** Garage Guru sarkhe projects (`/g/:projectId/...`). */
export const GARAGE_NAV = [
    { to: "", menu: "dashboard", label: "nav.dashboard", icon: LayoutDashboard, group: "nav.group.overview" },
    { to: "garages", menu: "garages", label: "gg.nav.garages", icon: Store, group: "nav.group.operations" },
    { to: "users", menu: "users", label: "nav.users", icon: Users, group: "nav.group.operations" },
];
/** Project cha template pramane menus (access matrix, tickets, counts). */
export const navFor = (p) => {
    const tpl = templateOf(p);
    return tpl === "society" ? SOCIETY_NAV : tpl === "evermind" ? EVERMIND_NAV : tpl === "garage" ? GARAGE_NAV : NAV;
};
/** URL (`/g/garage-guru/garages`) → menu. */
export const garageMenuForPath = (pathname) => {
    const seg = pathname.split("/")[3] ?? "";
    return GARAGE_NAV.find((n) => n.to === seg)?.menu ?? "dashboard";
};
/** URL (`/e/evermind/companies`) → menu. */
export const evermindMenuForPath = (pathname) => {
    const seg = pathname.split("/")[3] ?? "";
    return EVERMIND_NAV.find((n) => n.to === seg)?.menu ?? "dashboard";
};
/** URL (`/s/societysarv/bills`) → menu. */
export const societyMenuForPath = (pathname) => {
    const seg = pathname.split("/")[3] ?? "";
    return SOCIETY_NAV.find((n) => n.to === seg)?.menu ?? "dashboard";
};
/** URL (`/p/noai/payouts/...`) → menu. */
export const menuForPath = (pathname) => {
    const seg = pathname.split("/")[3] ?? "";
    return NAV.find((n) => n.to === seg)?.menu ?? "dashboard";
};
