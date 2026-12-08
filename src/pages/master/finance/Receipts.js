import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Ban, Download, IndianRupee, Plus, Printer, Receipt as ReceiptIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cancelReceipt, finError, fmtDate, inr, MODE_LABEL, todayIso, useFinRefresh, useReceipts } from "@/api/fin";
import { DataTable, ErrorState, PageHeader, StatCard } from "@/components/ui/data";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Badge, Button, EmptyState, Input, Segmented, Select } from "@/components/ui/primitives";
import { downloadCsv } from "@/lib/utils";
import { ReceiptModal } from "./ReceiptModal";
import { ProjectSelect, useProjectName } from "./shared";
export const receiptPrintUrl = (id) => `${import.meta.env.BASE_URL}receipts/${id}/print`;
export function Receipts() {
    const list = useReceipts();
    const refresh = useFinRefresh();
    const projectName = useProjectName();
    const [adding, setAdding] = useState(false);
    const [cancelling, setCancelling] = useState(null);
    const [busy, setBusy] = useState(false);
    const [q, setQ] = useState("");
    const [project, setProject] = useState("");
    const [mode, setMode] = useState("");
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [show, setShow] = useState("active");
    const all = list.data ?? [];
    const term = q.trim().toLowerCase();
    const rows = all.filter((r) => r.status === show &&
        (!project || r.projectId === project) &&
        (!mode || r.mode === mode) &&
        (!from || r.date >= from) &&
        (!to || r.date <= to) &&
        (!term || [r.number, r.client.name, r.invoiceNumber, r.reference].some((v) => v?.toLowerCase().includes(term))));
    const stats = useMemo(() => {
        const live = all.filter((r) => r.status === "active");
        const today = todayIso();
        const month = today.slice(0, 7);
        return {
            month: live.filter((r) => r.date.startsWith(month)).reduce((s, r) => s + r.amount, 0),
            today: live.filter((r) => r.date === today).reduce((s, r) => s + r.amount, 0),
            filtered: rows.reduce((s, r) => s + r.amount, 0),
            advances: live.filter((r) => !r.invoiceId).reduce((s, r) => s + r.amount, 0),
        };
    }, [all, rows]);
    const cancel = async (reason) => {
        if (!cancelling)
            return;
        setBusy(true);
        try {
            await cancelReceipt(cancelling.id, reason);
            toast.success(`Receipt ${cancelling.number} cancelled`);
            setCancelling(null);
            await refresh();
        }
        catch (err) {
            toast.error(finError(err));
        }
        finally {
            setBusy(false);
        }
    };
    const columns = [
        { key: "number", header: "Receipt", sticky: true, cell: (r) => _jsx("span", { className: "font-mono text-xs font-semibold whitespace-nowrap", children: r.number }) },
        {
            key: "client",
            header: "Client",
            cell: (r) => (_jsxs("div", { className: "min-w-40", children: [_jsx("p", { className: "truncate font-medium", children: r.client.name }), _jsx("p", { className: "truncate text-[11px] text-muted", children: projectName(r.projectId) })] })),
        },
        { key: "date", header: "Date", cell: (r) => _jsx("span", { className: "text-xs whitespace-nowrap", children: fmtDate(r.date) }) },
        {
            key: "invoice",
            header: "Invoice",
            hideSm: true,
            cell: (r) => (r.invoiceNumber ? _jsx("span", { className: "font-mono text-xs", children: r.invoiceNumber }) : _jsx(Badge, { tone: "violet", children: "Advance" })),
        },
        {
            key: "mode",
            header: "Mode",
            hideSm: true,
            cell: (r) => (_jsxs("span", { className: "text-xs whitespace-nowrap", children: [MODE_LABEL[r.mode], r.reference && _jsx("span", { className: "block text-[11px] text-muted", children: r.reference })] })),
        },
        { key: "amount", header: "Amount", className: "text-right", cell: (r) => _jsx("span", { className: "font-medium whitespace-nowrap tabular", children: inr(r.amount) }) },
        {
            key: "act",
            header: "",
            className: "text-right",
            cell: (r) => (_jsxs("div", { className: "flex justify-end gap-1", onClick: (e) => e.stopPropagation(), children: [_jsx(Button, { size: "icon", variant: "ghost", className: "size-8", title: "Print / PDF", onClick: () => window.open(receiptPrintUrl(r.id), "_blank"), children: _jsx(Printer, { className: "size-4" }) }), r.status === "active" && (_jsx(Button, { size: "icon", variant: "ghost", className: "size-8", title: "Cancel receipt", onClick: () => setCancelling(r), children: _jsx(Ban, { className: "size-4" }) }))] })),
        },
    ];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Receipts", description: "Payments received, linked to invoices. Numbered RCT/FY/0001.", actions: _jsxs(_Fragment, { children: [_jsx(Button, { icon: _jsx(Download, { className: "size-4" }), disabled: rows.length === 0, onClick: () => downloadCsv("receipts.csv", rows.map((r) => ({
                                number: r.number,
                                date: r.date,
                                client: r.client.name,
                                project: projectName(r.projectId),
                                invoice: r.invoiceNumber ?? "",
                                mode: MODE_LABEL[r.mode],
                                reference: r.reference,
                                amount: r.amount,
                                status: r.status,
                                cancelReason: r.cancelReason ?? "",
                            }))), children: "CSV" }), _jsx(Button, { variant: "primary", icon: _jsx(Plus, { className: "size-4" }), onClick: () => setAdding(true), children: "New receipt" })] }) }), _jsxs("div", { className: "mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4", children: [_jsx(StatCard, { index: 0, tone: "green", label: "Received this month", value: inr(stats.month), icon: _jsx(IndianRupee, { className: "size-4" }), loading: list.isLoading }), _jsx(StatCard, { index: 1, label: "Received today", value: inr(stats.today), icon: _jsx(ReceiptIcon, { className: "size-4" }), loading: list.isLoading }), _jsx(StatCard, { index: 2, tone: "violet", label: "Advances (no invoice)", value: inr(stats.advances), icon: _jsx(IndianRupee, { className: "size-4" }), loading: list.isLoading }), _jsx(StatCard, { index: 3, tone: "blue", label: "Total of list below", value: inr(stats.filtered), icon: _jsx(IndianRupee, { className: "size-4" }), loading: list.isLoading })] }), _jsxs("div", { className: "mb-3 flex flex-wrap items-center gap-2", children: [_jsx("div", { className: "w-full sm:w-64", children: _jsx(Input, { value: q, placeholder: "Search number, client, invoice, UTR", onChange: (e) => setQ(e.target.value) }) }), _jsx(ProjectSelect, { className: "w-full sm:w-auto", value: project, onChange: setProject, allLabel: "All projects" }), _jsxs(Select, { className: "w-full sm:w-auto", value: mode, onChange: (e) => setMode(e.target.value), "aria-label": "Mode", children: [_jsx("option", { value: "", children: "All modes" }), Object.entries(MODE_LABEL).map(([v, l]) => (_jsx("option", { value: v, children: l }, v)))] }), _jsxs("div", { className: "flex w-full items-center gap-1.5 text-xs text-muted sm:w-auto", children: [_jsx("span", { className: "whitespace-nowrap", children: "Date" }), _jsx(Input, { type: "date", className: "min-w-0 flex-1 sm:w-38 sm:flex-none", value: from, onChange: (e) => setFrom(e.target.value), "aria-label": "From" }), _jsx("span", { children: "\u2013" }), _jsx(Input, { type: "date", className: "min-w-0 flex-1 sm:w-38 sm:flex-none", value: to, onChange: (e) => setTo(e.target.value), "aria-label": "To" })] })] }), _jsx(Segmented, { className: "mb-3", value: show, onChange: setShow, options: [
                    { value: "active", label: "Receipts", count: all.filter((r) => r.status === "active").length },
                    { value: "cancelled", label: "Cancelled", count: all.filter((r) => r.status === "cancelled").length },
                ] }), list.error ? (_jsx(ErrorState, { error: list.error, onRetry: () => list.refetch() })) : (_jsx(DataTable, { columns: columns, rows: rows, rowKey: (r) => r.id, loading: list.isLoading, onRowClick: (r) => window.open(receiptPrintUrl(r.id), "_blank"), card: (r) => (_jsxs("div", { className: "space-y-1.5", children: [_jsxs("div", { className: "flex items-center justify-between gap-2", children: [_jsx("span", { className: "font-mono text-xs font-semibold", children: r.number }), _jsx("span", { className: "font-semibold tabular", children: inr(r.amount) })] }), _jsx("p", { className: "truncate text-sm font-medium", children: r.client.name }), _jsxs("p", { className: "text-xs text-muted", children: [fmtDate(r.date), " \u00B7 ", MODE_LABEL[r.mode], " \u00B7 ", r.invoiceNumber ?? "Advance"] })] })), empty: _jsx(EmptyState, { icon: _jsx(ReceiptIcon, { className: "size-5" }), title: all.length ? "No receipts match these filters" : "No receipts yet", description: all.length ? undefined : "Record a payment here, or use Record payment on an invoice." }) })), _jsx(ReceiptModal, { open: adding, onClose: () => setAdding(false) }), _jsx(ConfirmDialog, { open: !!cancelling, onClose: () => setCancelling(null), onConfirm: cancel, loading: busy, tone: "danger", withReason: true, reasonPlaceholder: "Why is it cancelled? (bounced cheque, wrong entry\u2026)", title: `Cancel receipt ${cancelling?.number ?? ""}?`, description: "The invoice balance goes back up and the Accounts income entry is removed. The number stays in the series as cancelled.", confirmLabel: "Cancel receipt" })] }));
}
