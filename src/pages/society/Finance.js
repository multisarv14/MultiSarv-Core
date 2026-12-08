import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Download, Wallet } from "lucide-react";
import { useState } from "react";
import { listExpenses, listRevenues } from "@/api/society";
import { DataTable, ErrorState, PageHeader } from "@/components/ui/data";
import { Badge, Button, EmptyState, Segmented } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { money } from "@/lib/format";
import { downloadCsv } from "@/lib/utils";
import { matches, SearchBox, Totals } from "./parts";
import { enumLabel, useSociety, useSocietyQuery } from "./state";
export function Finance() {
    const { current } = useSociety();
    const expenses = useSocietyQuery("expenses", listExpenses);
    const revenues = useSocietyQuery("revenues", listRevenues);
    const [tab, setTab] = useState("expenses");
    const [q, setQ] = useState("");
    const ex = (expenses.data ?? []).filter((e) => matches(q, e.title, e.vendorName, e.category, e.receiptNumber));
    const rv = (revenues.data ?? []).filter((r) => matches(q, r.title, r.payerName, r.flatNumber, r.source, r.receiptNumber));
    const spent = (expenses.data ?? []).reduce((n, e) => n + e.amount, 0);
    const earned = (revenues.data ?? []).reduce((n, r) => n + r.amount, 0);
    const exCols = [
        { key: "date", header: t("soc.col.date"), cell: (e) => _jsx("span", { className: "whitespace-nowrap text-muted", children: e.date || "—" }) },
        {
            key: "title",
            header: t("soc.col.title"),
            cell: (e) => (_jsxs("div", { className: "min-w-0 max-w-xs", children: [_jsx("p", { className: "truncate font-medium", children: e.title }), _jsx("p", { className: "truncate text-[11px] text-muted", children: e.vendorName })] })),
        },
        { key: "cat", header: t("soc.col.category"), hideSm: true, cell: (e) => _jsx(Badge, { children: enumLabel(e.category) }) },
        { key: "amount", header: t("soc.col.amount"), cell: (e) => _jsx("span", { className: "font-semibold tabular text-rose-600 dark:text-rose-400", children: money(e.amount) }) },
        { key: "mode", header: t("soc.col.mode"), hideSm: true, cell: (e) => _jsx("span", { className: "text-muted", children: enumLabel(e.paymentMode) }) },
        { key: "approved", header: t("soc.col.approvedBy"), hideSm: true, cell: (e) => _jsx("span", { className: "text-muted", children: e.approvedBy || "—" }) },
    ];
    const rvCols = [
        { key: "date", header: t("soc.col.date"), cell: (r) => _jsx("span", { className: "whitespace-nowrap text-muted", children: r.date || "—" }) },
        {
            key: "title",
            header: t("soc.col.title"),
            cell: (r) => (_jsxs("div", { className: "min-w-0 max-w-xs", children: [_jsx("p", { className: "truncate font-medium", children: r.title }), _jsx("p", { className: "truncate text-[11px] text-muted", children: [r.payerName, r.flatNumber].filter(Boolean).join(" · ") })] })),
        },
        { key: "src", header: t("soc.col.category"), hideSm: true, cell: (r) => _jsx(Badge, { children: enumLabel(r.source) }) },
        { key: "amount", header: t("soc.col.amount"), cell: (r) => _jsx("span", { className: "font-semibold tabular text-emerald-600 dark:text-emerald-400", children: money(r.amount) }) },
        { key: "mode", header: t("soc.col.mode"), hideSm: true, cell: (r) => _jsx("span", { className: "text-muted", children: enumLabel(r.paymentMode) }) },
        { key: "receipt", header: t("soc.col.receipt"), hideSm: true, cell: (r) => _jsx("span", { className: "font-mono text-xs", children: r.receiptNumber || "—" }) },
    ];
    const active = tab === "expenses" ? expenses : revenues;
    const csv = () => tab === "expenses"
        ? downloadCsv("expenses.csv", ex.map((e) => ({ date: e.date, title: e.title, category: e.category, amount: e.amount, vendor: e.vendorName, mode: e.paymentMode, approvedBy: e.approvedBy, receipt: e.receiptNumber, notes: e.notes })))
        : downloadCsv("revenue.csv", rv.map((r) => ({ date: r.date, title: r.title, source: r.source, amount: r.amount, payer: r.payerName, flat: r.flatNumber, mode: r.paymentMode, receipt: r.receiptNumber })));
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("soc.nav.finance"), description: t("soc.finance.desc"), actions: _jsxs(_Fragment, { children: [_jsx(SearchBox, { value: q, onChange: setQ, placeholder: t("soc.finance.search") }), _jsx(Button, { icon: _jsx(Download, { className: "size-4" }), disabled: (tab === "expenses" ? ex : rv).length === 0, onClick: csv, children: "CSV" })] }) }), _jsx(Totals, { items: [
                    { label: t("soc.field.cash"), value: money(current?.cash) },
                    { label: t("soc.field.bank"), value: money(current?.bank) },
                    { label: t("soc.finance.spent"), value: money(spent), tone: "text-rose-600 dark:text-rose-400" },
                    { label: t("soc.finance.earned"), value: money(earned), tone: "text-emerald-600 dark:text-emerald-400" },
                ] }), _jsx(Segmented, { className: "mb-3", value: tab, onChange: setTab, options: [
                    { value: "expenses", label: t("soc.finance.expenses"), count: expenses.data?.length },
                    { value: "revenue", label: t("soc.finance.revenue"), count: revenues.data?.length },
                ] }), active.error ? (_jsx(ErrorState, { error: active.error, onRetry: active.refetch })) : tab === "expenses" ? (_jsx(DataTable, { columns: exCols, rows: ex, rowKey: (e) => e.docId, loading: expenses.isLoading, empty: _jsx(EmptyState, { icon: _jsx(Wallet, { className: "size-5" }), title: t("soc.finance.emptyExpenses") }) })) : (_jsx(DataTable, { columns: rvCols, rows: rv, rowKey: (r) => r.docId, loading: revenues.isLoading, empty: _jsx(EmptyState, { icon: _jsx(Wallet, { className: "size-5" }), title: t("soc.finance.emptyRevenue") }) }))] }));
}
