import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Download, FileText } from "lucide-react";
import { useState } from "react";
import { listBills, PAYMENT_STATUSES } from "@/api/society";
import { DataTable, ErrorState, PageHeader } from "@/components/ui/data";
import { Button, EmptyState, Segmented, Select } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { money } from "@/lib/format";
import { downloadCsv } from "@/lib/utils";
import { BillBadge, billLabel, matches, SearchBox, Totals } from "./parts";
import { enumLabel, useSocietyQuery } from "./state";
export function Bills() {
    const list = useSocietyQuery("bills", listBills);
    const [status, setStatus] = useState("all");
    const [month, setMonth] = useState("");
    const [q, setQ] = useState("");
    const all = list.data ?? [];
    const months = [...new Set(all.map((b) => b.billMonth).filter(Boolean))];
    const inMonth = all.filter((b) => !month || b.billMonth === month);
    const rows = inMonth.filter((b) => (status === "all" || b.status === status) && matches(q, b.flatNumber, b.residentName, b.receiptNumber));
    const billed = inMonth.reduce((n, b) => n + b.totalAmount, 0);
    const collected = inMonth.reduce((n, b) => n + b.amountPaid, 0);
    const columns = [
        { key: "month", header: t("soc.col.month"), cell: (b) => _jsx("span", { className: "whitespace-nowrap", children: b.billMonth || "—" }) },
        {
            key: "flat",
            header: t("soc.col.flat"),
            cell: (b) => (_jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "font-mono font-semibold", children: b.flatNumber }), _jsx("p", { className: "truncate text-[11px] text-muted", children: b.residentName })] })),
        },
        { key: "total", header: t("soc.col.total"), cell: (b) => _jsx("span", { className: "font-semibold tabular", children: money(b.totalAmount) }) },
        { key: "paid", header: t("soc.col.paid"), cell: (b) => _jsx("span", { className: "tabular", children: money(b.amountPaid) }) },
        { key: "status", header: t("soc.col.status"), cell: (b) => _jsx(BillBadge, { status: b.status }) },
        { key: "due", header: t("soc.col.due"), hideSm: true, cell: (b) => _jsx("span", { className: "text-muted", children: b.dueDate || "—" }) },
        {
            key: "receipt",
            header: t("soc.col.receipt"),
            hideSm: true,
            cell: (b) => b.receiptNumber ? (_jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "font-mono text-xs", children: b.receiptNumber }), _jsx("p", { className: "text-[11px] text-muted", children: [b.paidDate, b.paymentMode && enumLabel(b.paymentMode)].filter(Boolean).join(" · ") })] })) : (_jsx("span", { className: "text-muted", children: "\u2014" })),
        },
    ];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("soc.nav.bills"), description: t("soc.bills.desc"), actions: _jsxs(_Fragment, { children: [_jsx(SearchBox, { value: q, onChange: setQ, placeholder: t("soc.bills.search") }), _jsxs(Select, { className: "min-w-0 flex-1 sm:w-40 sm:flex-none", value: month, onChange: (e) => setMonth(e.target.value), children: [_jsx("option", { value: "", children: t("soc.filter.allMonths") }), months.map((m) => (_jsx("option", { value: m, children: m }, m)))] }), _jsx(Button, { icon: _jsx(Download, { className: "size-4" }), disabled: rows.length === 0, onClick: () => downloadCsv("maintenance-bills.csv", rows.map((b) => ({
                                month: b.billMonth,
                                flat: b.flatNumber,
                                resident: b.residentName,
                                total: b.totalAmount,
                                paid: b.amountPaid,
                                lateFee: b.lateFeeAmount,
                                status: b.status,
                                dueDate: b.dueDate,
                                paidDate: b.paidDate,
                                mode: b.paymentMode,
                                reference: b.transactionRef,
                                receipt: b.receiptNumber,
                            }))), children: "CSV" })] }) }), _jsx(Totals, { items: [
                    { label: t("soc.bills.billed"), value: money(billed) },
                    { label: t("soc.bills.collected"), value: money(collected), tone: "text-emerald-600 dark:text-emerald-400" },
                    { label: t("soc.bills.outstanding"), value: money(billed - collected), tone: "text-rose-600 dark:text-rose-400" },
                    { label: t("soc.bills.count"), value: inMonth.length },
                ] }), _jsx(Segmented, { className: "mb-3", value: status, onChange: setStatus, options: [
                    { value: "all", label: t("soc.filter.all"), count: inMonth.length },
                    ...PAYMENT_STATUSES.map((s) => ({ value: s, label: billLabel(s), count: inMonth.filter((b) => b.status === s).length })),
                ] }), list.error ? (_jsx(ErrorState, { error: list.error, onRetry: list.refetch })) : (_jsx(DataTable, { columns: columns, rows: rows, rowKey: (b) => b.docId, loading: list.isLoading, empty: _jsx(EmptyState, { icon: _jsx(FileText, { className: "size-5" }), title: t("soc.bills.empty") }) }))] }));
}
