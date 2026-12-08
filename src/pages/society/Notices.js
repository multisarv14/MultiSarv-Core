import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Megaphone, Pin } from "lucide-react";
import { listNotices } from "@/api/society";
import { ErrorState, PageHeader } from "@/components/ui/data";
import { rise } from "@/components/ui/motion";
import { Badge, Card, EmptyState, Skeleton } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { enumLabel, useSocietyQuery } from "./state";
export function Notices() {
    const list = useSocietyQuery("notices", listNotices);
    const rows = list.data ?? [];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("soc.nav.notices"), description: t("soc.notices.desc") }), list.error ? (_jsx(ErrorState, { error: list.error, onRetry: list.refetch })) : list.isLoading ? (_jsx("div", { className: "grid gap-4 md:grid-cols-2", children: Array.from({ length: 4 }).map((_, i) => (_jsx(Skeleton, { className: "h-36 rounded-2xl" }, i))) })) : rows.length === 0 ? (_jsx(Card, { children: _jsx(EmptyState, { icon: _jsx(Megaphone, { className: "size-5" }), title: t("soc.notices.empty") }) })) : (_jsx("div", { className: "grid gap-4 md:grid-cols-2", children: rows.map((n, i) => (_jsxs(Card, { className: "animate-rise p-5", style: rise(i), children: [_jsxs("div", { className: "flex items-start justify-between gap-3", children: [_jsx("h3", { className: "font-semibold", children: n.title }), n.isPinned && (_jsxs(Badge, { tone: "accent", children: [_jsx(Pin, { className: "size-3" }), " ", t("soc.notices.pinned")] }))] }), _jsxs("div", { className: "mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted", children: [_jsx(Badge, { children: enumLabel(n.category) }), _jsx("span", { children: n.publishedDate }), n.authorRole && _jsxs("span", { children: ["\u00B7 ", n.authorRole] })] }), _jsx("p", { className: "mt-3 text-sm whitespace-pre-line text-muted", children: n.content })] }, n.docId))) }))] }));
}
