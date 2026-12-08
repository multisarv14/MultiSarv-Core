import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Bot, Building2, CircleArrowUp, Coins, IndianRupee, TrendingUp, Users } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { getOverview, getReport, PLANS } from "@/api/evermind";
import { DataTable, ErrorState, PageHeader, StatCard } from "@/components/ui/data";
import { Card, CardHeader, EmptyState, Input } from "@/components/ui/primitives";
import { allows, useProject } from "@/context/project";
import { t } from "@/i18n";
import { money, num } from "@/lib/format";
import { cn, downloadCsv } from "@/lib/utils";
import { PlanBadge, planLabel, thisMonth, useEmQuery } from "./parts";
export function EverMindDashboard() {
    const { project, menus } = useProject();
    const navigate = useNavigate();
    const overview = useEmQuery(["overview"], getOverview);
    const [month, setMonth] = useState(thisMonth);
    const report = useEmQuery(["report", month], (p) => getReport(p, month));
    const o = overview.data;
    const go = (to) => (allows(menus, to) ? () => navigate(`/e/${project.id}/${to}`) : undefined);
    const columns = [
        {
            key: "company",
            header: t("em.col.company"),
            cell: (r) => (_jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "truncate font-medium", children: r.company }), _jsx(PlanBadge, { plan: r.plan })] })),
        },
        { key: "calls", header: t("em.col.calls"), hideSm: true, cell: (r) => _jsx("span", { className: "tabular", children: num(r.calls) }) },
        { key: "credits", header: t("em.col.credits"), hideSm: true, cell: (r) => _jsx("span", { className: "tabular", children: num(r.credits) }) },
        { key: "cost", header: t("em.col.aiCost"), cell: (r) => _jsx("span", { className: "tabular", children: money(r.aiCostInr) }) },
        { key: "revenue", header: t("em.col.revenue"), cell: (r) => _jsx("span", { className: "tabular", children: money(r.revenueInr) }) },
        {
            key: "margin",
            header: t("em.col.margin"),
            cell: (r) => (_jsx("span", { className: cn("font-semibold tabular", r.marginInr < 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"), children: money(r.marginInr) })),
        },
    ];
    const rows = report.data?.rows ?? [];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: project.name, description: t("em.dash.desc") }), overview.error ? (_jsx(ErrorState, { error: overview.error, onRetry: overview.refetch })) : (_jsxs("div", { className: "grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6", children: [_jsx(StatCard, { index: 0, label: t("em.stat.companies"), value: num(o?.companies), icon: _jsx(Building2, { className: "size-4" }), loading: overview.isLoading, onClick: go("companies") }), _jsx(StatCard, { index: 1, tone: "blue", label: t("em.stat.users"), value: num(o?.users), icon: _jsx(Users, { className: "size-4" }), loading: overview.isLoading, onClick: go("users") }), _jsx(StatCard, { index: 2, tone: "amber", label: t("em.nav.upgrades"), value: num(o?.upgradeRequests), icon: _jsx(CircleArrowUp, { className: "size-4" }), loading: overview.isLoading, onClick: go("upgrades") }), _jsx(StatCard, { index: 3, tone: "violet", label: t("em.stat.calls"), value: num(o?.month.calls), icon: _jsx(Bot, { className: "size-4" }), loading: overview.isLoading }), _jsx(StatCard, { index: 4, tone: "red", label: t("em.stat.aiCost"), value: money(o?.month.aiCostInr), icon: _jsx(Coins, { className: "size-4" }), loading: overview.isLoading }), _jsx(StatCard, { index: 5, tone: "green", label: t("em.stat.revenue"), value: money(o?.month.revenueInr), icon: _jsx(IndianRupee, { className: "size-4" }), loading: overview.isLoading })] })), _jsxs("div", { className: "mt-6 grid gap-4 lg:grid-cols-3", children: [_jsxs(Card, { className: "lg:col-span-1", children: [_jsx(CardHeader, { title: t("em.dash.plans") }), _jsx("div", { className: "space-y-3 px-5 pb-5", children: PLANS.map((plan) => {
                                    const n = o?.plans[plan] ?? 0;
                                    const pct = o?.companies ? Math.round((n / o.companies) * 100) : 0;
                                    return (_jsxs("div", { children: [_jsxs("div", { className: "mb-1 flex items-center justify-between text-sm", children: [_jsx("span", { className: "font-medium", children: planLabel(plan) }), _jsxs("span", { className: "text-muted tabular", children: [num(n), " \u00B7 ", pct, "%"] })] }), _jsx("div", { className: "h-2 overflow-hidden rounded-full bg-surface-2", children: _jsx("div", { className: "h-full rounded-full bg-accent transition-all", style: { width: `${pct}%` } }) })] }, plan));
                                }) })] }), _jsxs("div", { className: "lg:col-span-2", children: [_jsxs("div", { className: "mb-2 flex flex-wrap items-center gap-2", children: [_jsx(TrendingUp, { className: "size-4 text-muted" }), _jsx("p", { className: "flex-1 text-sm font-semibold", children: t("em.dash.report") }), _jsx(Input, { type: "month", className: "w-40", value: month, max: thisMonth(), onChange: (e) => e.target.value && setMonth(e.target.value) }), _jsx("button", { type: "button", className: "text-xs font-medium text-accent hover:underline disabled:opacity-40", disabled: rows.length === 0, onClick: () => downloadCsv(`evermind-${month}.csv`, rows.map((r) => ({ ...r }))), children: "CSV" })] }), report.error ? (_jsx(ErrorState, { error: report.error, onRetry: report.refetch })) : (_jsx(DataTable, { columns: columns, rows: rows, rowKey: (r) => r.companyId, loading: report.isLoading, empty: _jsx(EmptyState, { icon: _jsx(Bot, { className: "size-5" }), title: t("em.dash.reportEmpty") }) }))] })] })] }));
}
