import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Phone, PhoneCall } from "lucide-react";
import { listContacts } from "@/api/society";
import { ErrorState, PageHeader } from "@/components/ui/data";
import { rise } from "@/components/ui/motion";
import { Badge, Card, EmptyState, Skeleton } from "@/components/ui/primitives";
import { getLang, t } from "@/i18n";
import { useSocietyQuery } from "./state";
export function Contacts() {
    const list = useSocietyQuery("contacts", listContacts);
    const rows = list.data ?? [];
    const mr = getLang() === "mr";
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("soc.nav.contacts"), description: t("soc.contacts.desc") }), list.error ? (_jsx(ErrorState, { error: list.error, onRetry: list.refetch })) : list.isLoading ? (_jsx("div", { className: "grid gap-3 sm:grid-cols-2 xl:grid-cols-3", children: Array.from({ length: 6 }).map((_, i) => (_jsx(Skeleton, { className: "h-24 rounded-2xl" }, i))) })) : rows.length === 0 ? (_jsx(Card, { children: _jsx(EmptyState, { icon: _jsx(PhoneCall, { className: "size-5" }), title: t("soc.contacts.empty") }) })) : (_jsx("div", { className: "grid gap-3 sm:grid-cols-2 xl:grid-cols-3", children: rows.map((c, i) => (_jsxs(Card, { className: "animate-rise flex items-center gap-3 p-4", style: rise(i), children: [_jsx("span", { className: "flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent", children: _jsx(Phone, { className: "size-4" }) }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "truncate text-sm font-semibold", children: (mr && c.titleMr) || c.titleEn || c.name }), _jsx("p", { className: "truncate text-xs text-muted", children: c.name }), _jsx("a", { href: `tel:${c.phoneNumber}`, className: "font-mono text-xs text-accent hover:underline", children: c.phoneNumber })] }), c.category && _jsx(Badge, { children: c.category })] }, c.docId))) }))] }));
}
