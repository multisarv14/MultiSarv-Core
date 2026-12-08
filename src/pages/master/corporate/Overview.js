import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { AlertTriangle, BadgeIndianRupee, CalendarClock, ChevronLeft, ChevronRight, Download, Landmark, PieChart, ScrollText, ShieldCheck, TrendingUp, Users } from "lucide-react";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { fieldLabel, kindLabel, optionLabel, useCorpHistory, useCorpReport } from "@/api/corporate";
import { ErrorState, PageHeader, StatCard } from "@/components/ui/data";
import { Badge, Button, Card, CardHeader, Input, Segmented, Select, Skeleton } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { date, dateTime, money, moneyCompact, num } from "@/lib/format";
import { downloadCsv } from "@/lib/utils";
import { actionLabel, DaysBadge, HISTORY_ACTIONS, HistoryList, useSchema, ymd } from "./shared";
/** Kind + id → tya section cha page, drawer ughda. */
function useOpen(schema) {
    const navigate = useNavigate();
    return (kind, id) => {
        const k = schema?.kinds.find((x) => x.kind === kind);
        if (!k)
            return;
        const s = schema.sections.find((x) => x.kinds.includes(kind));
        navigate(`/corporate/${s.key}?tab=${kind}&open=${kind}:${id}`);
    };
}
function ListCard({ title, icon, empty, children, action }) {
    return (_jsxs(Card, { className: "animate-rise", children: [_jsx(CardHeader, { title: _jsxs("span", { className: "inline-flex items-center gap-2", children: [icon, " ", title] }), action: action }), empty ? _jsx("p", { className: "px-5 pb-5 text-xs text-muted", children: t("corp.report.nothing") }) : _jsx("ul", { className: "divide-y divide-border border-t border-border", children: children })] }));
}
function Row({ onClick, children }) {
    return (_jsx("li", { children: _jsx("button", { type: "button", onClick: onClick, className: "flex w-full items-center gap-3 px-5 py-2.5 text-left text-sm transition hover:bg-surface-2/60", children: children }) }));
}
function Report({ schema }) {
    const { data, error, refetch, isLoading } = useCorpReport();
    const open = useOpen(schema);
    const navigate = useNavigate();
    if (error)
        return _jsx(ErrorState, { error: error, onRetry: () => refetch() });
    if (isLoading || !data)
        return _jsx(Skeleton, { className: "h-[36rem] rounded-2xl" });
    const kind = (k) => schema.kinds.find((x) => x.kind === k);
    const field = (k, f) => kind(k).fields.find((x) => x.key === f);
    const cap = data.capital.latest;
    const val = data.valuation.latest;
    const exportCapTable = () => downloadCsv(`cap-table-${data.today}.csv`, data.capTable.rows.map((r) => ({
        [fieldLabel(field("shareholders", "name"))]: r.name,
        [fieldLabel(field("shareholders", "holderType"))]: optionLabel(field("shareholders", "holderType"), r.holderType),
        ...Object.fromEntries(Object.keys(data.capTable.classTotals).map((c) => [optionLabel(field("shareTxns", "shareClass"), c), r.byClass[c] ?? 0])),
        [t("corp.f.shares")]: r.shares,
        [t("corp.f.percent")]: r.percent,
        [t("corp.f.invested")]: r.invested,
    })));
    return (_jsxs("div", { className: "space-y-4", children: [data.company && (_jsxs(Card, { className: "animate-rise flex flex-wrap items-center gap-x-6 gap-y-1 px-5 py-4", children: [_jsx("p", { className: "text-base font-semibold", children: data.company.name }), data.company.cin && _jsxs("span", { className: "font-mono text-xs text-muted", children: ["CIN ", data.company.cin] }), data.company.incorporationDate && _jsx("span", { className: "text-xs text-muted", children: t("corp.report.since", { date: date(ymd(data.company.incorporationDate)) }) })] })), _jsxs("div", { className: "grid grid-cols-2 gap-3 lg:grid-cols-4", children: [_jsx(StatCard, { index: 0, label: t("corp.report.directors"), value: num(data.counts.directors), icon: _jsx(Users, { className: "size-4" }), onClick: () => navigate("/corporate/directors") }), _jsx(StatCard, { index: 1, label: t("corp.report.paidUp"), value: cap ? moneyCompact(Number(cap.paidUpCapital)) : "—", hint: cap ? t("corp.report.ofAuthorized", { amount: moneyCompact(Number(cap.authorizedCapital)) }) : undefined, icon: _jsx(Landmark, { className: "size-4" }), tone: "blue", onClick: () => navigate("/corporate/capital") }), _jsx(StatCard, { index: 2, label: t("corp.report.valuation"), value: val ? moneyCompact(Number(val.valuation)) : "—", hint: val ? date(ymd(val.date)) : undefined, spark: data.valuation.series.length > 1 ? data.valuation.series.map((v) => Number(v.valuation)) : undefined, icon: _jsx(TrendingUp, { className: "size-4" }), tone: "violet", onClick: () => navigate("/corporate/capital?tab=valuations") }), _jsx(StatCard, { index: 3, label: t("corp.report.overdue"), value: num(data.compliance.overdue.length), hint: t("corp.report.pendingFiled", { pending: data.compliance.pending, filed: data.compliance.filedThisFy }), icon: _jsx(AlertTriangle, { className: "size-4" }), tone: data.compliance.overdue.length ? "red" : "green", onClick: () => navigate("/corporate/compliance") })] }), _jsxs("div", { className: "grid gap-3 sm:grid-cols-3", children: [_jsx(StatCard, { label: t("corp.report.committed"), value: money(data.investors.commitment), icon: _jsx(BadgeIndianRupee, { className: "size-4" }), hint: t("corp.report.activeInvestors", { n: data.counts.investors }) }), _jsx(StatCard, { label: t("corp.report.received"), value: money(data.investors.received), icon: _jsx(BadgeIndianRupee, { className: "size-4" }), tone: "green" }), _jsx(StatCard, { label: t("corp.report.pendingAmt"), value: money(data.investors.pending), icon: _jsx(BadgeIndianRupee, { className: "size-4" }), tone: "amber" })] }), _jsxs("div", { className: "grid items-start gap-4 lg:grid-cols-[1.4fr_1fr]", children: [_jsxs(Card, { className: "animate-rise", children: [_jsx(CardHeader, { title: _jsxs("span", { className: "inline-flex items-center gap-2", children: [_jsx(PieChart, { className: "size-4" }), " ", t("corp.report.capTable")] }), subtitle: t("corp.report.totalShares", { n: num(data.capTable.totalShares) }), action: data.capTable.rows.length > 0 && (_jsx(Button, { size: "sm", icon: _jsx(Download, { className: "size-3.5" }), onClick: exportCapTable, children: "CSV" })) }), data.capTable.rows.length === 0 ? (_jsx("p", { className: "px-5 pb-5 text-xs text-muted", children: t("corp.report.noShares") })) : (_jsx("ul", { className: "space-y-3 px-5 pb-5", children: data.capTable.rows.map((r) => (_jsx("li", { children: _jsxs("button", { type: "button", className: "w-full text-left", onClick: () => open("shareholders", r.id), children: [_jsxs("div", { className: "flex items-baseline justify-between gap-3 text-sm", children: [_jsx("span", { className: "truncate font-medium", children: r.name }), _jsxs("span", { className: "shrink-0 text-xs text-muted tabular", children: [num(r.shares), " \u00B7 ", _jsxs("span", { className: "font-semibold text-text", children: [r.percent.toFixed(2), "%"] })] })] }), _jsx("div", { className: "mt-1 h-2 overflow-hidden rounded-full bg-surface-2", children: _jsx("div", { className: "h-full rounded-full bg-accent transition-all", style: { width: `${Math.max(1, r.percent)}%` } }) })] }) }, r.id))) }))] }), _jsxs("div", { className: "space-y-4", children: [_jsx(ListCard, { title: t("corp.report.complianceDue"), icon: _jsx(CalendarClock, { className: "size-4" }), empty: !data.compliance.overdue.length && !data.compliance.upcoming.length, children: [...data.compliance.overdue, ...data.compliance.upcoming].slice(0, 10).map((c) => (_jsxs(Row, { onClick: () => open("compliance", c.id), children: [_jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "block truncate font-medium", children: c._title }), _jsx("span", { className: "text-xs text-muted", children: [c.form, optionLabel(field("compliance", "authority"), c.authority), date(ymd(c.dueDate))].filter(Boolean).join(" · ") })] }), _jsx(DaysBadge, { days: c.daysLeft })] }, c.id))) }), _jsx(ListCard, { title: t("corp.report.renewals"), icon: _jsx(ShieldCheck, { className: "size-4" }), empty: !data.renewals.length, children: data.renewals.slice(0, 10).map((r) => (_jsxs(Row, { onClick: () => open(r.kind, r.id), children: [_jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "block truncate font-medium", children: r._title }), _jsxs("span", { className: "text-xs text-muted", children: [kindLabel(kind(r.kind)), " \u00B7 ", date(ymd(r.date))] })] }), _jsx(DaysBadge, { days: r.days })] }, `${r.kind}${r.id}`))) }), _jsx(ListCard, { title: t("corp.report.kyc"), icon: _jsx(Users, { className: "size-4" }), empty: !data.directors.kycDue.length, children: data.directors.kycDue.map((d) => (_jsxs(Row, { onClick: () => open("directors", d.id), children: [_jsx("span", { className: "min-w-0 flex-1 truncate font-medium", children: d.name }), d.din && _jsx("span", { className: "font-mono text-xs text-muted", children: d.din }), _jsx(Badge, { tone: d.kycStatus === "expired" ? "red" : "amber", children: d.kycStatus ? optionLabel(field("directors", "kycStatus"), d.kycStatus) : t("corp.report.kycUnknown") })] }, d.id))) })] })] }), _jsxs("div", { className: "grid items-start gap-4 lg:grid-cols-2", children: [_jsx(ListCard, { title: t("corp.report.shareHistory"), icon: _jsx(ScrollText, { className: "size-4" }), empty: !data.shareHistory.length, children: data.shareHistory.map((s) => (_jsxs(Row, { onClick: () => open("shareTxns", s.id), children: [_jsx(Badge, { tone: s.type === "transfer" || s.type === "transmission" ? "blue" : s.type === "buyback" ? "red" : "green", children: optionLabel(field("shareTxns", "type"), s.type) }), _jsx("span", { className: "min-w-0 flex-1 truncate text-xs", children: [s._refs.fromHolder, s._refs.toHolder].filter(Boolean).join(" → ") }), _jsxs("span", { className: "shrink-0 text-xs text-muted tabular", children: [num(s.shares), " \u00B7 ", date(ymd(s.date))] })] }, s.id))) }), _jsxs(Card, { className: "animate-rise", children: [_jsx(CardHeader, { title: t("corp.report.rpt"), subtitle: t("corp.report.rptHint", { n: data.relatedParty.count, from: date(ymd(data.fyStart)) }), action: _jsx("span", { className: "text-sm font-semibold tabular", children: money(data.relatedParty.fyTotal) }) }), Object.keys(data.relatedParty.byNature).length === 0 ? (_jsx("p", { className: "px-5 pb-5 text-xs text-muted", children: t("corp.report.nothing") })) : (_jsx("ul", { className: "divide-y divide-border border-t border-border", children: Object.entries(data.relatedParty.byNature)
                                    .sort((a, b) => b[1] - a[1])
                                    .map(([k, v]) => (_jsxs("li", { className: "flex items-center justify-between px-5 py-2.5 text-sm", children: [_jsx("span", { children: optionLabel(field("rpTransactions", "nature"), k) }), _jsx("span", { className: "font-medium tabular", children: money(v) })] }, k))) }))] })] }), _jsxs(Card, { className: "animate-rise", children: [_jsx(CardHeader, { title: t("corp.report.recent") }), _jsx("div", { className: "px-5 pt-1 pb-5", children: _jsx(HistoryList, { items: data.recent, schema: schema, showRecord: true, onOpen: open }) })] })] }));
}
const AUDIT_PAGE = 30;
/** Sagle Corporate Affairs badal — filters, pages, CSV. */
function AuditLog({ schema }) {
    const [kind, setKind] = useState("");
    const [action, setAction] = useState("");
    const [q, setQ] = useState("");
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [page, setPage] = useState(0);
    const params = { kind: kind || undefined, action: action || undefined, q: q.trim() || undefined, from: from || undefined, to: to || undefined };
    const { data, error, refetch, isFetching } = useCorpHistory({ ...params, offset: page * AUDIT_PAGE, limit: AUDIT_PAGE });
    const all = useCorpHistory({ ...params, offset: 0, limit: 500 });
    const open = useOpen(schema);
    const total = data?.total ?? 0;
    const exportCsv = () => {
        const kindName = (k) => {
            const d = schema.kinds.find((x) => x.kind === k);
            return d ? kindLabel(d) : k;
        };
        downloadCsv(`corporate-audit-${new Date().toISOString().slice(0, 10)}.csv`, (all.data?.rows ?? []).map((h) => ({
            [t("corp.audit.when")]: h.at ? new Date(h.at) : "",
            [t("corp.audit.who")]: `${h.byName} <${h.byEmail}>`,
            [t("corp.audit.action")]: actionLabel(h.action),
            [t("corp.audit.type")]: kindName(h.kind),
            [t("corp.audit.record")]: h.recordTitle,
            [t("corp.audit.changes")]: h.changes.map((c) => c.field).join(", ") || h.file?.name || h.reason || "",
        })));
    };
    return (_jsxs("div", { className: "space-y-3", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx("div", { className: "w-full sm:w-56", children: _jsx(Input, { value: q, placeholder: t("corp.audit.search"), onChange: (e) => (setQ(e.target.value), setPage(0)) }) }), _jsxs(Select, { className: "w-48", value: kind, onChange: (e) => (setKind(e.target.value), setPage(0)), children: [_jsx("option", { value: "", children: t("corp.audit.allTypes") }), schema.kinds.map((k) => (_jsx("option", { value: k.kind, children: kindLabel(k) }, k.kind)))] }), _jsxs(Select, { className: "w-40", value: action, onChange: (e) => (setAction(e.target.value), setPage(0)), children: [_jsx("option", { value: "", children: t("corp.audit.allActions") }), HISTORY_ACTIONS.map((a) => (_jsx("option", { value: a, children: actionLabel(a) }, a)))] }), _jsx(Input, { type: "date", className: "w-38", value: from, onChange: (e) => (setFrom(e.target.value), setPage(0)), "aria-label": t("corp.filter.from") }), _jsx("span", { className: "text-xs text-muted", children: "\u2013" }), _jsx(Input, { type: "date", className: "w-38", value: to, onChange: (e) => (setTo(e.target.value), setPage(0)), "aria-label": t("corp.filter.to") }), _jsx(Button, { size: "sm", className: "ml-auto", icon: _jsx(Download, { className: "size-3.5" }), disabled: !all.data?.rows.length, onClick: exportCsv, children: t("act.exportCsv") })] }), error ? (_jsx(ErrorState, { error: error, onRetry: () => refetch() })) : (_jsxs(Card, { className: "p-5", children: [!data ? _jsx(Skeleton, { className: "h-64" }) : _jsx(HistoryList, { items: data.rows, schema: schema, showRecord: true, onOpen: open }), total > AUDIT_PAGE && (_jsxs("div", { className: "mt-4 flex items-center justify-between border-t border-border pt-3 text-xs text-muted", children: [_jsxs("span", { className: "tabular", children: [t("corp.pageOf", { from: num(page * AUDIT_PAGE + 1), to: num(Math.min(total, (page + 1) * AUDIT_PAGE)), total: num(total) }), isFetching && " …"] }), _jsxs("div", { className: "flex gap-1", children: [_jsx(Button, { size: "icon", variant: "ghost", className: "size-8", disabled: page === 0, onClick: () => setPage((p) => p - 1), children: _jsx(ChevronLeft, { className: "size-4" }) }), _jsx(Button, { size: "icon", variant: "ghost", className: "size-8", disabled: (page + 1) * AUDIT_PAGE >= total, onClick: () => setPage((p) => p + 1), children: _jsx(ChevronRight, { className: "size-4" }) })] })] }))] })), _jsx("p", { className: "text-[11px] text-muted", children: t("corp.audit.hint", { at: dateTime(new Date()) }) })] }));
}
/** `/corporate` — reports (cap table, capital, compliance …) ani audit log. */
export function CorporateOverview() {
    const s = useSchema();
    const [params, setParams] = useSearchParams();
    const tab = params.get("tab") === "audit" ? "audit" : "overview";
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: _jsxs("span", { className: "inline-flex items-center gap-2", children: [t("master.nav.corporate"), " ", _jsx(Badge, { tone: "violet", children: t("corp.confidential") })] }), description: t("corp.subtitle"), actions: _jsx(Segmented, { value: tab, onChange: (v) => setParams(v === "audit" ? { tab: "audit" } : {}, { replace: true }), options: [
                        { value: "overview", label: t("corp.nav.overview") },
                        { value: "audit", label: t("corp.audit.title") },
                    ] }) }), s.error ? _jsx(ErrorState, { error: s.error, onRetry: () => s.refetch() }) : !s.schema ? _jsx(Skeleton, { className: "h-96 rounded-2xl" }) : tab === "audit" ? _jsx(AuditLog, { schema: s.schema }) : _jsx(Report, { schema: s.schema })] }));
}
