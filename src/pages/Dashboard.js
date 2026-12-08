import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ArrowRight, BadgeCheck, Banknote, CheckCircle2, IndianRupee, Landmark, ListChecks, Scale, ShieldAlert, TrendingUp, Users, Wallet, } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, } from "recharts";
import { ErrorState, PageHeader, StatCard } from "@/components/ui/data";
import { CountUp, rise } from "@/components/ui/motion";
import { Card, CardHeader, EmptyState, Segmented, Skeleton } from "@/components/ui/primitives";
import { roleLabel, taskLabel } from "@/components/ui/status";
import { useProject } from "@/context/project";
import { useDashboard } from "@/hooks/queries";
import { t } from "@/i18n";
import { dayLabel, money, moneyCompact, num } from "@/lib/format";
import { cn } from "@/lib/utils";
const METRICS = [
    { value: "gmv", label: "dash.metric.gmv", money: true },
    { value: "revenue", label: "dash.metric.revenue", money: true },
    { value: "tasks", label: "dash.metric.tasks", money: false },
    { value: "signups", label: "dash.metric.signups", money: false },
];
const day = (iso) => dayLabel(new Date(`${iso}T12:00:00`));
function ChartTip({ children }) {
    return _jsx("div", { className: "rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-pop", children: children });
}
/** Ekach hue chi bar list — magnitude sathi (10 rang na vaparta). */
function BarList({ rows, onClick, }) {
    const max = Math.max(1, ...rows.map((r) => r.value));
    return (_jsx("ul", { className: "space-y-1", children: rows.map((r, i) => (_jsx("li", { className: "animate-rise", style: rise(i), children: _jsxs("button", { onClick: onClick ? () => onClick(r.key) : undefined, className: cn("group relative flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left text-sm", onClick && "hover:bg-surface-2"), title: `${r.label}: ${num(r.value)}`, children: [_jsx("span", { className: "absolute inset-y-0.5 left-0 rounded-[4px] bg-accent/15 transition-all duration-700 ease-out group-hover:bg-accent/25", style: { width: `${Math.max(r.value > 0 ? 2 : 0, (r.value / max) * 100)}%` } }), _jsx("span", { className: "relative truncate", children: r.label }), _jsxs("span", { className: "relative flex shrink-0 items-baseline gap-2", children: [r.extra && _jsx("span", { className: "text-[11px] text-muted", children: r.extra }), _jsx("span", { className: "font-medium tabular", children: num(r.value) })] })] }) }, r.key))) }));
}
function TrendChart({ data, metric }) {
    const fmt = (v) => (metric.money ? moneyCompact(v) : num(v));
    return (_jsx(ResponsiveContainer, { width: "100%", height: "100%", children: _jsxs(AreaChart, { data: data, margin: { top: 8, right: 16, bottom: 0, left: 0 }, children: [_jsx("defs", { children: _jsxs("linearGradient", { id: "trendFill", x1: "0", y1: "0", x2: "0", y2: "1", children: [_jsx("stop", { offset: "0%", stopColor: "var(--accent)", stopOpacity: 0.3 }), _jsx("stop", { offset: "100%", stopColor: "var(--accent)", stopOpacity: 0 })] }) }), _jsx(CartesianGrid, { vertical: false, stroke: "var(--border)", strokeDasharray: "3 3" }), _jsx(XAxis, { dataKey: "day", tickFormatter: day, tickLine: false, axisLine: false, tick: { fill: "var(--muted)", fontSize: 11 }, minTickGap: 24 }), _jsx(YAxis, { tickLine: false, axisLine: false, width: 56, allowDecimals: false, tick: { fill: "var(--muted)", fontSize: 11 }, tickFormatter: fmt }), _jsx(Tooltip, { cursor: { stroke: "var(--muted)", strokeDasharray: "3 3" }, content: ({ active, payload }) => {
                        if (!active || !payload?.length)
                            return null;
                        const p = payload[0].payload;
                        return (_jsxs(ChartTip, { children: [_jsx("p", { className: "mb-1 font-medium text-muted", children: day(p.day) }), _jsx("p", { className: "font-semibold tabular", children: metric.money ? money(p[metric.value]) : num(p[metric.value]) }), metric.value === "gmv" && _jsx("p", { className: "text-muted tabular", children: t("dash.trend.holds", { n: num(p.holds) }) })] }));
                    } }), _jsx(Area, { type: "monotone", dataKey: metric.value, stroke: "var(--accent)", strokeWidth: 2, fill: "url(#trendFill)", animationDuration: 900, activeDot: { r: 5, strokeWidth: 2, stroke: "var(--surface)" } }, metric.value)] }) }));
}
const ROLE_COLORS = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];
function RoleDonut({ rows, onClick, }) {
    const total = rows.reduce((s, r) => s + r.value, 0);
    return (_jsxs("div", { className: "flex flex-col items-center gap-4 sm:flex-row", children: [_jsxs("div", { className: "relative size-40 shrink-0", children: [_jsx(ResponsiveContainer, { width: "100%", height: "100%", children: _jsxs(PieChart, { children: [_jsx(Pie, { data: rows, dataKey: "value", nameKey: "label", innerRadius: "68%", outerRadius: "100%", paddingAngle: total > 0 ? 2 : 0, stroke: "var(--surface)", strokeWidth: 2, cornerRadius: 4, animationDuration: 900, onClick: (d) => onClick(d.key), className: "cursor-pointer", children: rows.map((r, i) => (_jsx(Cell, { fill: ROLE_COLORS[i] }, r.key))) }), _jsx(Tooltip, { content: ({ active, payload }) => active && payload?.length ? (_jsxs(ChartTip, { children: [_jsx("p", { className: "font-medium", children: payload[0].name }), _jsx("p", { className: "tabular", children: num(payload[0].value) })] })) : null })] }) }), _jsxs("div", { className: "pointer-events-none absolute inset-0 flex flex-col items-center justify-center", children: [_jsx("span", { className: "text-2xl font-semibold tabular", children: _jsx(CountUp, { value: total, format: num }) }), _jsx("span", { className: "text-[11px] text-muted", children: t("word.total") })] })] }), _jsx("ul", { className: "w-full flex-1 space-y-1.5", children: rows.map((r, i) => (_jsx("li", { className: "animate-rise", style: rise(i + 2), children: _jsxs("button", { onClick: () => onClick(r.key), className: "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition hover:bg-surface-2", children: [_jsx("span", { className: "size-2.5 shrink-0 rounded-full", style: { background: ROLE_COLORS[i] } }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "block truncate", children: r.label }), _jsxs("span", { className: "block text-[11px] text-muted tabular", children: [total ? Math.round((r.value / total) * 100) : 0, "%", r.fresh > 0 && (_jsx("span", { className: "ml-1.5 font-medium text-emerald-600 dark:text-emerald-400", children: t("dash.roles.new", { n: num(r.fresh) }) }))] })] }), _jsx("span", { className: "font-semibold tabular", children: num(r.value) })] }) }, r.key))) })] }));
}
function Funnel({ f }) {
    const steps = [
        { label: t("dash.funnel.posted"), value: f.posted, shade: "bg-accent/30" },
        { label: t("dash.funnel.accepted"), value: f.accepted, shade: "bg-accent/55" },
        { label: t("dash.funnel.completed"), value: f.completed, shade: "bg-accent" },
    ];
    const base = Math.max(1, f.posted);
    return (_jsxs("div", { className: "space-y-3", children: [steps.map((s, i) => (_jsxs("div", { className: "animate-rise", style: rise(i), children: [_jsxs("div", { className: "mb-1 flex items-baseline justify-between text-sm", children: [_jsx("span", { children: s.label }), _jsxs("span", { className: "flex items-baseline gap-2", children: [_jsx("span", { className: "font-semibold tabular", children: num(s.value) }), _jsxs("span", { className: "w-10 text-right text-[11px] text-muted tabular", children: [Math.round((s.value / base) * 100), "%"] })] })] }), _jsx("div", { className: "h-2.5 overflow-hidden rounded-full bg-surface-2", children: _jsx("div", { className: cn("h-full rounded-full transition-[width] duration-1000 ease-out", s.shade), style: { width: `${(s.value / base) * 100}%` } }) })] }, s.label))), f.posted > 0 && (_jsx("p", { className: "pt-1 text-xs text-muted", children: t("dash.funnel.cancelRate", { pct: Math.round((f.cancelled / f.posted) * 100) }) }))] }));
}
export function Dashboard() {
    const { project } = useProject();
    const navigate = useNavigate();
    const [range, setRange] = useState("30");
    const [metricKey, setMetricKey] = useState("gmv");
    const { data, isLoading, error, refetch } = useDashboard(Number(range));
    const base = `/p/${project.id}`;
    if (error)
        return _jsx(ErrorState, { error: error, onRetry: refetch });
    const loading = isLoading || !data;
    const series = (k) => data?.trend.map((d) => d[k]) ?? [];
    const sum = (k) => series(k).reduce((s, v) => s + v, 0);
    const metric = METRICS.find((m) => m.value === metricKey);
    const metricTotal = sum(metricKey);
    const peak = data?.trend.reduce((best, d) => (!best || d[metricKey] > best[metricKey] ? d : best), null);
    const days = Number(range);
    const queues = [
        { label: t("dash.attention.kyc"), value: data?.pendingKyc, icon: BadgeCheck, to: "kyc", tone: "text-amber-500" },
        { label: t("dash.attention.disputes"), value: data?.openDisputes, icon: Scale, to: "disputes", tone: "text-rose-500" },
        {
            label: t("dash.attention.payouts"),
            value: data?.pendingPayouts,
            icon: Banknote,
            to: "payouts",
            tone: "text-cyan-500",
            extra: data && data.pendingPayoutAmount > 0 ? t("dash.attention.toSettle", { amount: money(data.pendingPayoutAmount) }) : undefined,
        },
    ];
    const allClear = data && !data.pendingKyc && !data.openDisputes && !data.pendingPayouts;
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("nav.dashboard"), description: t("dash.subtitle", { project: project.name }), actions: _jsx(Segmented, { value: range, onChange: setRange, options: ["7", "30", "90"].map((v) => ({ value: v, label: t(`dash.range.${v}`) })) }) }), _jsxs("div", { className: "grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6", children: [_jsx(StatCard, { index: 0, label: t("dash.kpi.gmv"), value: _jsx(CountUp, { value: sum("gmv"), format: moneyCompact }), icon: _jsx(IndianRupee, { className: "size-4" }), loading: loading, hint: t("time.lastDays", { n: days }), spark: series("gmv") }), _jsx(StatCard, { index: 1, label: t("dash.kpi.revenue"), value: _jsx(CountUp, { value: data?.feesInRange ?? 0, format: moneyCompact }), icon: _jsx(TrendingUp, { className: "size-4" }), tone: "green", loading: loading, hint: data && t("dash.kpi.lifetime", { amount: moneyCompact(data.feesLifetime) }), spark: series("revenue") }), _jsx(StatCard, { index: 2, label: t("dash.kpi.escrow"), value: _jsx(CountUp, { value: data?.escrowHeld ?? 0, format: moneyCompact }), icon: _jsx(Landmark, { className: "size-4" }), tone: "amber", loading: loading, hint: t("dash.kpi.liability") }), _jsx(StatCard, { index: 3, label: t("dash.kpi.released"), value: _jsx(CountUp, { value: data?.releasedInRange ?? 0, format: moneyCompact }), icon: _jsx(Wallet, { className: "size-4" }), tone: "violet", loading: loading, hint: t("time.lastDays", { n: days }) }), _jsx(StatCard, { index: 4, label: t("dash.kpi.live"), value: _jsx(CountUp, { value: data?.liveTasks ?? 0, format: num }), icon: _jsx(ListChecks, { className: "size-4" }), tone: "blue", loading: loading, hint: data && t("dash.kpi.openToAccept", { n: num(data.openTasks) }), onClick: () => navigate(`${base}/tasks?status=live`), spark: series("tasks") }), _jsx(StatCard, { index: 5, label: t("dash.kpi.users"), value: _jsx(CountUp, { value: data?.totalUsers ?? 0, format: num }), icon: _jsx(Users, { className: "size-4" }), loading: loading, trend: data && data.newUsersInRange > 0 ? { value: data.newUsersInRange, label: `+${num(data.newUsersInRange)}` } : undefined, hint: t("dash.kpi.newIn", { n: days }), onClick: () => navigate(`${base}/users`), spark: series("signups") })] }), _jsxs("div", { className: "mt-4 grid gap-4 lg:grid-cols-3", children: [_jsxs(Card, { className: "animate-rise lg:col-span-2", style: rise(3), children: [_jsx(CardHeader, { title: t("dash.trend.title"), subtitle: loading
                                    ? undefined
                                    : `${t("dash.trend.subtitle", { total: metric.money ? money(metricTotal) : num(metricTotal) })}${peak && peak[metricKey] > 0 ? ` · ${t("dash.trend.peak", { day: day(peak.day) })}` : ""}`, action: _jsx(Segmented, { value: metricKey, onChange: setMetricKey, options: METRICS.map((m) => ({ value: m.value, label: t(m.label) })) }) }), _jsx("div", { className: "h-72 px-2 pb-3", children: loading ? _jsx(Skeleton, { className: "mx-3 h-full" }) : _jsx(TrendChart, { data: data.trend, metric: metric }) })] }), _jsxs(Card, { className: "animate-rise", style: rise(4), children: [_jsx(CardHeader, { title: t("dash.attention.title"), subtitle: t("dash.attention.subtitle") }), _jsxs("div", { className: "space-y-2 px-5 pb-5", children: [queues.map((q, i) => (_jsxs(Link, { to: `${base}/${q.to}`, style: rise(i + 5), className: "animate-rise group flex items-center gap-3 rounded-xl border border-border p-3 transition hover:-translate-y-0.5 hover:border-accent/40 hover:bg-surface-2/50", children: [_jsxs("span", { className: cn("relative flex size-9 items-center justify-center rounded-lg bg-surface-2", q.tone), children: [_jsx(q.icon, { className: "size-4" }), !loading && (q.value ?? 0) > 0 && (_jsxs("span", { className: "absolute -top-0.5 -right-0.5 flex size-2.5", children: [_jsx("span", { className: "animate-ping-soft absolute inset-0 rounded-full bg-rose-500/70" }), _jsx("span", { className: "relative size-2.5 rounded-full bg-rose-500" })] }))] }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "block text-sm font-medium", children: q.label }), q.extra && _jsx("span", { className: "block text-[11px] text-muted tabular", children: q.extra })] }), loading ? (_jsx(Skeleton, { className: "h-6 w-8" })) : (_jsx("span", { className: "text-xl font-semibold tabular", children: _jsx(CountUp, { value: q.value ?? 0, format: num }) })), _jsx(ArrowRight, { className: "size-4 text-muted transition group-hover:translate-x-0.5 group-hover:text-accent" })] }, q.to))), allClear && (_jsxs("p", { className: "flex items-center gap-2 px-1 pt-1 text-xs text-emerald-600 dark:text-emerald-400", children: [_jsx(CheckCircle2, { className: "size-3.5" }), t("dash.attention.clear")] })), data && data.blockedUsers > 0 && (_jsxs(Link, { to: `${base}/users?blocked=1`, className: "flex items-center gap-2 rounded-lg px-1 pt-1 text-xs text-muted hover:text-text", children: [_jsx(ShieldAlert, { className: "size-3.5 text-rose-500" }), t("dash.attention.blocked", { n: num(data.blockedUsers) })] }))] })] })] }), _jsxs("div", { className: "mt-4 grid gap-4 lg:grid-cols-3", children: [_jsxs(Card, { className: "animate-rise", style: rise(5), children: [_jsx(CardHeader, { title: t("dash.roles.title"), subtitle: t("dash.roles.subtitle") }), _jsx("div", { className: "px-5 pb-5", children: loading ? (_jsx(Skeleton, { className: "h-40" })) : (_jsx(RoleDonut, { rows: ["customer", "worker", "business"].map((r) => ({
                                        key: r,
                                        label: roleLabel(r),
                                        value: { customer: data.customers, worker: data.workers, business: data.businesses }[r],
                                        fresh: data.newUsersByRole[r],
                                    })), onClick: (role) => navigate(`${base}/users?role=${role}`) })) })] }), _jsxs(Card, { className: "animate-rise", style: rise(6), children: [_jsx(CardHeader, { title: t("dash.funnel.title"), subtitle: t("dash.funnel.subtitle") }), _jsx("div", { className: "px-5 pb-5", children: loading ? _jsx(Skeleton, { className: "h-36" }) : _jsx(Funnel, { f: data.funnel }) })] }), _jsxs(Card, { className: "animate-rise", style: rise(7), children: [_jsx(CardHeader, { title: t("dash.city.title"), subtitle: t("dash.city.subtitle") }), _jsx("div", { className: "px-3 pb-4", children: loading ? (_jsx(Skeleton, { className: "mx-2 h-36" })) : data.topCities.length === 0 ? (_jsx(EmptyState, { title: t("dash.noData"), className: "py-8" })) : (_jsx(BarList, { rows: data.topCities.map((c) => ({ key: c.name, label: c.name, value: c.count })) })) })] })] }), _jsxs("div", { className: "mt-4 grid gap-4 lg:grid-cols-2", children: [_jsxs(Card, { className: "animate-rise", style: rise(8), children: [_jsx(CardHeader, { title: t("dash.cat.title"), subtitle: t("dash.cat.subtitle") }), _jsx("div", { className: "px-3 pb-4", children: loading ? (_jsx(Skeleton, { className: "mx-2 h-48" })) : data.topCategories.length === 0 ? (_jsx(EmptyState, { title: t("dash.noData") })) : (_jsx(BarList, { rows: data.topCategories.map((c) => ({
                                        key: c.name,
                                        label: c.name,
                                        value: c.count,
                                        extra: t("dash.cat.avg", { amount: moneyCompact(c.budget / Math.max(1, c.count)) }),
                                    })) })) })] }), _jsxs(Card, { className: "animate-rise", style: rise(9), children: [_jsx(CardHeader, { title: t("dash.status.title"), subtitle: t("dash.status.subtitle") }), _jsxs("div", { className: "px-3 pb-4", children: [loading ? (_jsx(Skeleton, { className: "mx-2 h-64" })) : (_jsx(BarList, { rows: data.statusBreakdown.map((s) => ({ key: s.status, label: taskLabel(s.status), value: s.count })), onClick: (status) => navigate(`${base}/tasks?status=${status}`) })), data && (_jsxs("div", { className: "mt-4 grid grid-cols-2 gap-2 px-2", children: [_jsxs("div", { className: "rounded-xl bg-surface-2/60 p-3", children: [_jsx("p", { className: "text-[11px] text-muted", children: t("dash.completedTasks") }), _jsx("p", { className: "text-lg font-semibold tabular", children: _jsx(CountUp, { value: data.completedTasks, format: num }) })] }), _jsxs("div", { className: "rounded-xl bg-surface-2/60 p-3", children: [_jsx("p", { className: "text-[11px] text-muted", children: t("dash.feeRate") }), _jsxs("p", { className: "text-lg font-semibold tabular", children: [project.platformFeePercent, "%"] })] })] }))] })] })] })] }));
}
