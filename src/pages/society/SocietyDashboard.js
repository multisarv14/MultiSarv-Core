import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Building2, DoorOpen, FileText, IndianRupee, Landmark, MessageSquareWarning, Users, Wallet } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { blobSrc, getSocietyStats } from "@/api/society";
import { DataTable, ErrorState, PageHeader, StatCard } from "@/components/ui/data";
import { Badge, Card, CardHeader, KV } from "@/components/ui/primitives";
import { allows, useProject } from "@/context/project";
import { t } from "@/i18n";
import { money, num } from "@/lib/format";
import { useSociety, useSocietyQuery } from "./state";
export function SocietyDashboard() {
    const { project, menus } = useProject();
    const { societies, current, select } = useSociety();
    const navigate = useNavigate();
    const stats = useSocietyQuery("stats", getSocietyStats);
    const s = stats.data;
    const go = (to) => (allows(menus, to) ? () => navigate(`/s/${project.id}/${to}`) : undefined);
    const soc = current;
    const logo = blobSrc(soc.logo);
    const columns = [
        {
            key: "name",
            header: t("soc.col.society"),
            cell: (x) => (_jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "truncate font-medium", children: x.name }), _jsx("p", { className: "truncate font-mono text-[11px] text-muted", children: x.code })] })),
        },
        { key: "city", header: t("soc.col.city"), hideSm: true, cell: (x) => _jsx("span", { className: "text-muted", children: [x.city, x.state].filter(Boolean).join(", ") || "—" }) },
        { key: "flats", header: t("soc.col.flats"), cell: (x) => _jsx("span", { className: "tabular", children: num(x.totalFlats) }) },
        { key: "balance", header: t("soc.col.balance"), cell: (x) => _jsx("span", { className: "font-semibold tabular", children: money(x.cash + x.bank) }) },
        {
            key: "current",
            header: "",
            cell: (x) => (x.code === soc.code ? _jsx(Badge, { tone: "accent", dot: true, children: t("soc.picker.current") }) : null),
        },
    ];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: _jsxs("span", { className: "flex items-center gap-3", children: [logo ? (_jsx("img", { src: logo, alt: "", className: "size-9 rounded-xl object-cover ring-1 ring-border" })) : (_jsx("span", { className: "flex size-9 items-center justify-center rounded-xl bg-accent/10 text-accent", children: _jsx(Building2, { className: "size-5" }) })), soc.name] }), description: [soc.address, soc.city].filter(Boolean).join(" · ") || t("soc.dash.desc") }), stats.error ? (_jsx(ErrorState, { error: stats.error, onRetry: stats.refetch })) : (_jsxs("div", { className: "grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6", children: [_jsx(StatCard, { index: 0, label: t("soc.stat.members"), value: num(s?.members), icon: _jsx(Users, { className: "size-4" }), loading: stats.isLoading, onClick: go("residents") }), _jsx(StatCard, { index: 1, tone: "red", label: t("soc.stat.dues"), value: money(s?.dues), icon: _jsx(IndianRupee, { className: "size-4" }), loading: stats.isLoading, onClick: go("residents") }), _jsx(StatCard, { index: 2, tone: "amber", label: t("soc.queue.unpaid"), value: num(s?.unpaidBills), icon: _jsx(FileText, { className: "size-4" }), loading: stats.isLoading, onClick: go("bills") }), _jsx(StatCard, { index: 3, tone: "violet", label: t("soc.stat.openComplaints"), value: num(s?.openComplaints), icon: _jsx(MessageSquareWarning, { className: "size-4" }), loading: stats.isLoading, onClick: go("complaints") }), _jsx(StatCard, { index: 4, tone: "blue", label: t("soc.queue.inside"), value: num(s?.visitorsInside), icon: _jsx(DoorOpen, { className: "size-4" }), loading: stats.isLoading, onClick: go("visitors") }), _jsx(StatCard, { index: 5, tone: "green", label: t("soc.stat.balance"), value: money(soc.cash + soc.bank), icon: _jsx(Wallet, { className: "size-4" }), onClick: go("finance") })] })), _jsxs("div", { className: "mt-6 grid gap-4 lg:grid-cols-3", children: [_jsxs(Card, { className: "lg:col-span-1", children: [_jsx(CardHeader, { title: t("soc.dash.profile") }), _jsxs("div", { className: "divide-y divide-border px-5 pb-3", children: [_jsx(KV, { label: t("soc.field.code"), children: _jsx("span", { className: "font-mono", children: soc.code }) }), _jsx(KV, { label: t("soc.field.registration"), children: soc.registrationNumber || "—" }), _jsxs(KV, { label: t("soc.field.wingsFlats"), children: [num(soc.totalWings), " / ", num(soc.totalFlats)] }), _jsx(KV, { label: t("soc.field.cash"), children: money(soc.cash) }), _jsx(KV, { label: t("soc.field.bank"), children: money(soc.bank) }), _jsx(KV, { label: t("soc.field.contact"), children: soc.contactNumber || "—" }), _jsx(KV, { label: t("soc.field.email"), children: soc.email || "—" })] })] }), _jsxs("div", { className: "lg:col-span-2", children: [_jsxs("div", { className: "mb-2 flex items-center gap-2 text-sm font-semibold", children: [_jsx(Landmark, { className: "size-4 text-muted" }), t("soc.dash.all", { n: societies.length })] }), _jsx(DataTable, { columns: columns, rows: societies, rowKey: (x) => x.code, onRowClick: (x) => select(x.code) })] })] })] }));
}
