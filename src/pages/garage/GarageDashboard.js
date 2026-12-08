import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { CheckCircle2, ClipboardList, IndianRupee, Power, Store, UserPlus, Users, Wrench } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { getOverview } from "@/api/garage";
import { DataTable, ErrorState, PageHeader, StatCard } from "@/components/ui/data";
import { EmptyState } from "@/components/ui/primitives";
import { allows, useProject } from "@/context/project";
import { t } from "@/i18n";
import { date, money, num } from "@/lib/format";
import { ActiveBadge, useGgQuery } from "./parts";
export function GarageDashboard() {
    const { project, menus } = useProject();
    const navigate = useNavigate();
    const overview = useGgQuery(["overview"], getOverview);
    const o = overview.data;
    const go = (to) => (allows(menus, to) ? () => navigate(`/g/${project.id}/${to}`) : undefined);
    const canGarages = allows(menus, "garages");
    const columns = [
        {
            key: "name",
            header: t("gg.col.garage"),
            cell: (g) => (_jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "truncate font-medium", children: g.name }), _jsx("p", { className: "truncate font-mono text-[11px] text-muted", children: g.clientId || g.id })] })),
        },
        { key: "owner", header: t("gg.col.owner"), hideSm: true, cell: (g) => _jsx("span", { className: "truncate", children: g.ownerName || "—" }) },
        { key: "city", header: t("gg.col.city"), cell: (g) => _jsx("span", { className: "truncate", children: g.city || "—" }) },
        { key: "status", header: t("gg.col.status"), hideSm: true, cell: (g) => _jsx(ActiveBadge, { active: g.active }) },
        { key: "created", header: t("gg.col.registered"), cell: (g) => _jsx("span", { className: "text-xs text-muted", children: date(g.createdAt) }) },
    ];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: project.name, description: t("gg.dash.desc") }), overview.error ? (_jsx(ErrorState, { error: overview.error, onRetry: overview.refetch })) : (_jsxs("div", { className: "grid grid-cols-2 gap-3 lg:grid-cols-4", children: [_jsx(StatCard, { index: 0, label: t("gg.stat.garages"), value: num(o?.garages), hint: o ? t("gg.stat.activeOf", { active: num(o.active), inactive: num(o.inactive) }) : undefined, icon: _jsx(Store, { className: "size-4" }), loading: overview.isLoading, onClick: go("garages") }), _jsx(StatCard, { index: 1, tone: "green", label: t("gg.stat.setupDone"), value: num(o?.setupDone), icon: _jsx(CheckCircle2, { className: "size-4" }), loading: overview.isLoading }), _jsx(StatCard, { index: 2, tone: "blue", label: t("gg.stat.newGarages"), value: num(o?.newMonth), hint: o ? t("gg.stat.today", { n: num(o.newToday) }) : undefined, icon: _jsx(UserPlus, { className: "size-4" }), loading: overview.isLoading }), _jsx(StatCard, { index: 3, tone: "violet", label: t("gg.stat.users"), value: num(o?.users), icon: _jsx(Users, { className: "size-4" }), loading: overview.isLoading, onClick: go("users") }), _jsx(StatCard, { index: 4, tone: "amber", label: t("gg.stat.jobsMonth"), value: num(o?.jobsMonth), hint: o ? t("gg.stat.today", { n: num(o.jobsToday) }) : undefined, icon: _jsx(ClipboardList, { className: "size-4" }), loading: overview.isLoading }), _jsx(StatCard, { index: 5, tone: "green", label: t("gg.stat.billedMonth"), value: money(o?.billedMonth), icon: _jsx(IndianRupee, { className: "size-4" }), loading: overview.isLoading }), _jsx(StatCard, { index: 6, tone: "red", label: t("gg.stat.inactive"), value: num(o?.inactive), icon: _jsx(Power, { className: "size-4" }), loading: overview.isLoading }), _jsx(StatCard, { index: 7, tone: "blue", label: t("gg.stat.setupPending"), value: num(o ? o.garages - o.setupDone : undefined), icon: _jsx(Wrench, { className: "size-4" }), loading: overview.isLoading })] })), _jsx("p", { className: "mt-6 mb-2 text-sm font-semibold", children: t("gg.dash.latest") }), _jsx(DataTable, { columns: columns, rows: o?.latest ?? [], rowKey: (g) => g.id, loading: overview.isLoading, onRowClick: canGarages ? (g) => navigate(`/g/${project.id}/garages/${encodeURIComponent(g.id)}`) : undefined, empty: _jsx(EmptyState, { icon: _jsx(Store, { className: "size-5" }), title: t("gg.garages.empty") }) })] }));
}
