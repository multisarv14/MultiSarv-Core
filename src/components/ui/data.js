import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, RefreshCw } from "lucide-react";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { num } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button, Card, EmptyState, Skeleton } from "./primitives";
// ── Stat card ─────────────────────────────────────────────────────────
export function StatCard({ label, value, icon, hint, tone = "accent", loading, onClick, trend, spark, index, }) {
    const toneCls = {
        accent: "bg-accent/10 text-accent",
        green: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
        amber: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
        red: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
        blue: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
        violet: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    }[tone];
    return (_jsxs(Card, { onClick: onClick, style: index !== undefined ? { ["--i"]: index } : undefined, className: cn("group relative overflow-hidden p-4 transition duration-300", index !== undefined && "animate-rise", spark && spark.length > 1 && "pb-8", onClick && "cursor-pointer hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-pop"), children: [_jsxs("div", { className: "flex items-start justify-between gap-3", children: [_jsx("p", { className: "text-xs font-medium text-muted", children: label }), _jsx("span", { className: cn("flex size-8 items-center justify-center rounded-lg", toneCls), children: icon })] }), loading ? (_jsx(Skeleton, { className: "mt-2 h-7 w-24" })) : (_jsx("p", { className: "mt-1 text-2xl font-semibold tracking-tight tabular", children: value })), _jsxs("div", { className: "mt-1 flex min-h-4 items-center gap-2 text-[11px] text-muted", children: [trend && !loading && (_jsxs("span", { className: cn("inline-flex items-center gap-0.5 font-medium", trend.value >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"), children: [trend.value >= 0 ? _jsx(ArrowUpRight, { className: "size-3" }) : _jsx(ArrowDownRight, { className: "size-3" }), trend.label ?? trend.value] })), hint] }), spark && spark.length > 1 && !loading && _jsx(Sparkline, { values: spark })] }));
}
/** Card chya talashi halki area line — fakt disha dakhavte, axis nahi. */
function Sparkline({ values }) {
    const w = 100;
    const h = 28;
    const max = Math.max(...values);
    const min = Math.min(...values);
    const span = max - min || 1;
    const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 2 - ((v - min) / span) * (h - 6)]);
    const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
    return (_jsxs("svg", { viewBox: `0 0 ${w} ${h}`, preserveAspectRatio: "none", className: "pointer-events-none absolute inset-x-0 bottom-0 h-7 w-full opacity-60 transition-opacity group-hover:opacity-100", "aria-hidden": true, children: [_jsx("path", { d: `${line}L${w},${h}L0,${h}Z`, fill: "currentColor", className: "text-accent/10" }), _jsx("path", { d: line, fill: "none", stroke: "var(--accent)", strokeWidth: 1.5, vectorEffect: "non-scaling-stroke", strokeLinejoin: "round", strokeLinecap: "round", pathLength: 1, className: "[stroke-dasharray:1] [stroke-dashoffset:1] motion-safe:animate-[draw_1.1s_ease-out_0.2s_forwards] motion-reduce:[stroke-dashoffset:0]" })] }));
}
const colClass = (c) => cn(c.hideSm && "hidden md:table-cell", c.hideMd && "hidden xl:table-cell", c.sticky && "sticky left-0 z-[1] bg-surface");
export function DataTable({ columns, rows, rowKey, onRowClick, loading, empty, footer, card, }) {
    return (_jsxs(Card, { className: "overflow-hidden", children: [card && (_jsx("ul", { className: "divide-y divide-border md:hidden", children: loading && rows.length === 0
                    ? Array.from({ length: 5 }).map((_, i) => (_jsxs("li", { className: "space-y-2 p-4", children: [_jsx(Skeleton, { className: "h-4 w-1/3" }), _jsx(Skeleton, { className: "h-4 w-full" })] }, i)))
                    : rows.map((row) => (_jsx("li", { onClick: onRowClick ? () => onRowClick(row) : undefined, className: cn("p-4", onRowClick && "cursor-pointer active:bg-surface-2/70"), children: card(row) }, rowKey(row)))) })), _jsx("div", { className: cn("table-scroll overflow-x-auto", card && "hidden md:block"), children: _jsxs("table", { className: "w-full text-sm", children: [_jsx("thead", { children: _jsx("tr", { className: "border-b border-border bg-surface-2/60 text-left", children: columns.map((c) => (_jsx("th", { className: cn("px-3 py-2.5 text-[11px] font-semibold sm:px-4 tracking-wide whitespace-nowrap text-muted uppercase", colClass(c), c.sticky && "bg-surface-2", c.className), children: c.header }, c.key))) }) }), _jsx("tbody", { className: "divide-y divide-border", children: loading && rows.length === 0
                                ? Array.from({ length: 8 }).map((_, i) => (_jsx("tr", { children: columns.map((c) => (_jsx("td", { className: cn("px-3 py-3.5 sm:px-4", colClass(c)), children: _jsx(Skeleton, { className: "h-4 w-full max-w-36" }) }, c.key))) }, i)))
                                : rows.map((row) => (_jsx("tr", { onClick: onRowClick ? () => onRowClick(row) : undefined, className: cn("group transition-colors", onRowClick && "cursor-pointer hover:bg-surface-2/70"), children: columns.map((c) => (_jsx("td", { className: cn("px-3 py-3 align-middle sm:px-4", colClass(c), c.sticky && onRowClick && "group-hover:bg-surface-2", c.className), children: c.cell(row) }, c.key))) }, rowKey(row)))) })] }) }), !loading && rows.length === 0 && (empty ?? _jsx(EmptyState, { title: t("table.empty") })), footer] }));
}
export function LoadMore({ hasMore, loading, onClick, shown, }) {
    if (shown === 0)
        return null;
    return (_jsxs("div", { className: "flex items-center justify-between border-t border-border px-4 py-2.5 text-xs text-muted", children: [_jsx("span", { className: "tabular", children: t("table.shown", { n: num(shown) }) }), hasMore ? (_jsx(Button, { size: "sm", variant: "ghost", loading: loading, onClick: onClick, children: t("act.loadMore") })) : (_jsx("span", { children: t("table.end") }))] }));
}
export function ErrorState({ error, onRetry }) {
    return (_jsx(Card, { children: _jsx(EmptyState, { icon: _jsx(AlertTriangle, { className: "size-5 text-rose-500" }), title: t("state.loadFailed"), description: errorMessage(error), action: onRetry && (_jsx(Button, { size: "sm", icon: _jsx(RefreshCw, { className: "size-3.5" }), onClick: onRetry, children: t("act.retry") })) }) }));
}
export function PageHeader({ title, description, actions, }) {
    return (_jsxs("div", { className: "mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between", children: [_jsxs("div", { children: [_jsx("h1", { className: "text-xl font-semibold tracking-tight", children: title }), description && _jsx("p", { className: "mt-1 text-sm text-muted", children: description })] }), actions && _jsx("div", { className: "flex flex-wrap items-center gap-2", children: actions })] }));
}
