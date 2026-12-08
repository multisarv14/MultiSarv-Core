import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useQueryClient } from "@tanstack/react-query";
import { Ban, Download, FileText, IndianRupee, Mail, Pencil, Plus, Printer, Send, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { addDaysIso, finError, fmtDate, GST_RATES, inr, invoiceAction, invoiceState, previewTotals, saveInvoice, stateName, todayIso, useClients, useCompanyState, useFinRefresh, useInvoice, useInvoices, } from "@/api/fin";
import { DataTable, ErrorState, PageHeader, StatCard } from "@/components/ui/data";
import { ConfirmDialog, Drawer, Modal } from "@/components/ui/overlay";
import { Button, Card, EmptyState, Input, KV, Segmented, Select, Skeleton, Textarea } from "@/components/ui/primitives";
import { downloadCsv } from "@/lib/utils";
import { ReceiptModal } from "./ReceiptModal";
import { ClientSelect, Field, InvoiceBadge, ProjectSelect, useProjectName } from "./shared";
const pass = (i, f) => f === "all" ||
    (f === "draft" && i.status === "draft") ||
    (f === "unpaid" && (i.status === "issued" || i.status === "partial")) ||
    (f === "overdue" && i.overdue) ||
    (f === "paid" && i.status === "paid") ||
    (f === "cancelled" && i.status === "cancelled");
export const printUrl = (id) => `${import.meta.env.BASE_URL}invoicing/${id}/print`;
export function Invoicing() {
    const [params, setParams] = useSearchParams();
    const list = useInvoices();
    const projectName = useProjectName();
    const [filter, setFilter] = useState("all");
    const [q, setQ] = useState("");
    const [project, setProject] = useState("");
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [editing, setEditing] = useState(null);
    const openId = params.get("open");
    const setOpen = (id) => setParams((p) => {
        const n = new URLSearchParams(p);
        if (id)
            n.set("open", id);
        else
            n.delete("open");
        return n;
    }, { replace: !id });
    const all = list.data ?? [];
    const term = q.trim().toLowerCase();
    const rows = all.filter((i) => pass(i, filter) &&
        (!project || i.projectId === project) &&
        (!from || i.date >= from) &&
        (!to || i.date <= to) &&
        (!term || [i.number, i.client.name, i.client.gstin, ...i.lines.map((l) => l.description)].some((v) => v?.toLowerCase().includes(term))));
    const stats = useMemo(() => {
        const live = all.filter((i) => i.status !== "draft" && i.status !== "cancelled");
        const month = todayIso().slice(0, 7);
        return {
            outstanding: live.reduce((s, i) => s + i.balance, 0),
            overdue: live.filter((i) => i.overdue).reduce((s, i) => s + i.balance, 0),
            overdueCount: live.filter((i) => i.overdue).length,
            month: live.filter((i) => i.date.startsWith(month)).reduce((s, i) => s + i.total, 0),
            drafts: all.filter((i) => i.status === "draft").length,
        };
    }, [all]);
    const columns = [
        {
            key: "number",
            header: "Invoice",
            sticky: true,
            cell: (i) => _jsx("span", { className: "font-mono text-xs font-semibold whitespace-nowrap", children: i.number ?? "Draft" }),
        },
        {
            key: "client",
            header: "Client",
            cell: (i) => (_jsxs("div", { className: "min-w-40", children: [_jsx("p", { className: "truncate font-medium", children: i.client.name }), _jsx("p", { className: "truncate text-[11px] text-muted", children: projectName(i.projectId) })] })),
        },
        { key: "date", header: "Date", cell: (i) => _jsx("span", { className: "text-xs whitespace-nowrap", children: fmtDate(i.date) }) },
        { key: "due", header: "Due", hideSm: true, cell: (i) => _jsx("span", { className: "text-xs whitespace-nowrap text-muted", children: fmtDate(i.dueDate) }) },
        { key: "total", header: "Total", className: "text-right", cell: (i) => _jsx("span", { className: "font-medium whitespace-nowrap tabular", children: inr(i.total) }) },
        {
            key: "balance",
            header: "Balance",
            hideSm: true,
            className: "text-right",
            cell: (i) => _jsx("span", { className: "whitespace-nowrap text-muted tabular", children: i.status === "draft" || i.status === "cancelled" ? "—" : inr(i.balance) }),
        },
        { key: "status", header: "Status", cell: (i) => _jsx(InvoiceBadge, { invoice: i }) },
    ];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Invoicing", description: "GST invoices for every project and client \u2014 draft, issue, email, track payments.", actions: _jsxs(_Fragment, { children: [_jsx(Button, { icon: _jsx(Download, { className: "size-4" }), disabled: rows.length === 0, onClick: () => downloadCsv("invoices.csv", rows.map((i) => ({
                                number: i.number ?? "DRAFT",
                                date: i.date,
                                dueDate: i.dueDate,
                                client: i.client.name,
                                clientGstin: i.client.gstin,
                                project: projectName(i.projectId),
                                taxable: i.subtotal,
                                cgst: i.cgst,
                                sgst: i.sgst,
                                igst: i.igst,
                                roundOff: i.roundOff,
                                total: i.total,
                                paid: i.paid,
                                balance: i.balance,
                                status: invoiceState(i).label,
                            }))), children: "CSV" }), _jsx(Button, { variant: "primary", icon: _jsx(Plus, { className: "size-4" }), onClick: () => setEditing("new"), children: "New invoice" })] }) }), _jsxs("div", { className: "mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4", children: [_jsx(StatCard, { index: 0, label: "Outstanding", value: inr(stats.outstanding), icon: _jsx(IndianRupee, { className: "size-4" }), loading: list.isLoading, onClick: () => setFilter("unpaid") }), _jsx(StatCard, { index: 1, tone: "red", label: "Overdue", value: inr(stats.overdue), hint: `${stats.overdueCount} invoices`, icon: _jsx(Ban, { className: "size-4" }), loading: list.isLoading, onClick: () => setFilter("overdue") }), _jsx(StatCard, { index: 2, tone: "green", label: "Invoiced this month", value: inr(stats.month), icon: _jsx(FileText, { className: "size-4" }), loading: list.isLoading }), _jsx(StatCard, { index: 3, tone: "amber", label: "Drafts", value: String(stats.drafts), icon: _jsx(Pencil, { className: "size-4" }), loading: list.isLoading, onClick: () => setFilter("draft") })] }), _jsxs("div", { className: "mb-3 flex flex-wrap items-center gap-2", children: [_jsx("div", { className: "w-full sm:w-64", children: _jsx(Input, { value: q, placeholder: "Search number, client, GSTIN, item", onChange: (e) => setQ(e.target.value) }) }), _jsx(ProjectSelect, { className: "w-full sm:w-auto", value: project, onChange: setProject, allLabel: "All projects" }), _jsxs("div", { className: "flex w-full items-center gap-1.5 text-xs text-muted sm:w-auto", children: [_jsx("span", { className: "whitespace-nowrap", children: "Date" }), _jsx(Input, { type: "date", className: "min-w-0 flex-1 sm:w-38 sm:flex-none", value: from, onChange: (e) => setFrom(e.target.value), "aria-label": "From" }), _jsx("span", { children: "\u2013" }), _jsx(Input, { type: "date", className: "min-w-0 flex-1 sm:w-38 sm:flex-none", value: to, onChange: (e) => setTo(e.target.value), "aria-label": "To" })] })] }), _jsx(Segmented, { className: "mb-3", value: filter, onChange: setFilter, options: ["all", "draft", "unpaid", "overdue", "paid", "cancelled"].map((f) => ({
                    value: f,
                    label: { all: "All", draft: "Drafts", unpaid: "Unpaid", overdue: "Overdue", paid: "Paid", cancelled: "Cancelled" }[f],
                    count: all.filter((i) => pass(i, f)).length,
                })) }), list.error ? (_jsx(ErrorState, { error: list.error, onRetry: () => list.refetch() })) : (_jsx(DataTable, { columns: columns, rows: rows, rowKey: (i) => i.id, loading: list.isLoading, onRowClick: (i) => setOpen(i.id), card: (i) => (_jsxs("div", { className: "space-y-1.5", children: [_jsxs("div", { className: "flex items-center justify-between gap-2", children: [_jsx("span", { className: "font-mono text-xs font-semibold", children: i.number ?? "Draft" }), _jsx(InvoiceBadge, { invoice: i })] }), _jsx("p", { className: "truncate text-sm font-medium", children: i.client.name }), _jsxs("div", { className: "flex items-center justify-between text-xs text-muted", children: [_jsxs("span", { children: [fmtDate(i.date), " \u00B7 due ", fmtDate(i.dueDate)] }), _jsx("span", { className: "font-semibold text-text tabular", children: inr(i.total) })] })] })), empty: _jsx(EmptyState, { icon: _jsx(FileText, { className: "size-5" }), title: all.length ? "No invoices match these filters" : "No invoices yet", description: all.length ? undefined : "Create the first invoice, or set up a billing plan to generate them.", action: !all.length && (_jsx(Button, { size: "sm", variant: "primary", icon: _jsx(Plus, { className: "size-3.5" }), onClick: () => setEditing("new"), children: "New invoice" })) }) })), _jsx(InvoiceEditor, { invoice: editing === "new" ? null : editing, open: !!editing, onClose: () => setEditing(null), onSaved: (id) => setOpen(id) }), _jsx(InvoiceDrawer, { id: openId, onClose: () => setOpen(null), onEdit: (i) => setEditing(i) })] }));
}
// ── Editor ───────────────────────────────────────────────────────────
const blankLine = () => ({ description: "", sac: "998314", qty: 1, rate: 0, gstRate: 18 });
export function InvoiceEditor({ invoice, open, onClose, onSaved }) {
    const refresh = useFinRefresh();
    const { data: clients } = useClients();
    const sellerState = useCompanyState();
    const [clientId, setClientId] = useState("");
    const [projectId, setProjectId] = useState("");
    const [date, setDate] = useState(todayIso());
    const [dueDate, setDueDate] = useState(addDaysIso(todayIso(), 15));
    const [lines, setLines] = useState([blankLine()]);
    const [notes, setNotes] = useState("");
    const [terms, setTerms] = useState("Payment due by the due date. Please quote the invoice number with your payment.");
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (!open)
            return;
        setClientId(invoice?.clientId ?? "");
        setProjectId(invoice?.projectId ?? "");
        setDate(invoice?.date ?? todayIso());
        setDueDate(invoice?.dueDate ?? addDaysIso(todayIso(), 15));
        setLines(invoice?.lines.map((l) => ({ description: l.description, sac: l.sac, qty: l.qty, rate: l.rate, gstRate: l.gstRate })) ?? [blankLine()]);
        setNotes(invoice?.notes ?? "");
        if (invoice)
            setTerms(invoice.terms);
    }, [open, invoice]);
    const client = clients?.find((c) => c.id === clientId) ?? null;
    const interState = !!sellerState && !!client?.stateCode && client.stateCode !== sellerState;
    const totals = previewTotals(lines, interState);
    const setLine = (i, patch) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
    const pickClient = (c) => {
        setClientId(c?.id ?? "");
        if (c?.projectId && !projectId)
            setProjectId(c.projectId);
    };
    const save = async () => {
        setBusy(true);
        try {
            const { id } = await saveInvoice(invoice?.id ?? null, { clientId, projectId, date, dueDate, lines, notes, terms });
            toast.success(invoice ? "Draft updated" : "Draft invoice created — review it, then Issue or Send");
            await refresh();
            onClose();
            onSaved?.(id);
        }
        catch (err) {
            toast.error(finError(err));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsx(Modal, { open: open, onClose: onClose, size: "xl", title: invoice ? "Edit draft invoice" : "New invoice", description: "Saved as a draft. The invoice number is given when you issue or send it.", footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, children: "Cancel" }), _jsx(Button, { variant: "primary", loading: busy, disabled: !clientId || lines.some((l) => !l.description.trim()), onClick: save, children: "Save draft" })] }), children: _jsxs("div", { className: "space-y-5", children: [_jsxs("div", { className: "grid gap-4 sm:grid-cols-2 lg:grid-cols-4", children: [_jsx(Field, { label: "Client *", className: "sm:col-span-2", children: _jsx(ClientSelect, { value: clientId, onChange: pickClient, projectId: projectId }) }), _jsx(Field, { label: "Project", children: _jsx(ProjectSelect, { className: "w-full", value: projectId, onChange: setProjectId }) }), _jsx(Field, { label: "Place of supply", hint: client ? (interState ? "IGST" : "CGST + SGST") : undefined, children: _jsx(Input, { readOnly: true, value: client ? stateName(client.stateCode) || "Same state (not set)" : "—" }) }), _jsx(Field, { label: "Invoice date *", children: _jsx(Input, { type: "date", value: date, onChange: (e) => setDate(e.target.value) }) }), _jsx(Field, { label: "Due date *", children: _jsx(Input, { type: "date", value: dueDate, min: date, onChange: (e) => setDueDate(e.target.value) }) })] }), !sellerState && (_jsx("p", { className: "rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300", children: "Your company GSTIN is not set in Settings \u2192 Company Profile, so tax is split as CGST + SGST. Add it to get IGST right for other states." })), _jsxs("div", { children: [_jsx("p", { className: "mb-2 text-sm font-semibold", children: "Items" }), _jsx("div", { className: "space-y-3", children: lines.map((l, i) => (_jsxs("div", { className: "grid grid-cols-2 gap-2 rounded-xl border border-border p-3 sm:grid-cols-[minmax(0,1fr)_6rem_5rem_7rem_6rem_auto] sm:items-end sm:border-0 sm:p-0", children: [_jsx(Field, { label: i === 0 ? "Description *" : "", className: "col-span-2 sm:col-span-1", children: _jsx(Input, { value: l.description, placeholder: "e.g. App maintenance \u2013 December", onChange: (e) => setLine(i, { description: e.target.value }) }) }), _jsx(Field, { label: i === 0 ? "SAC / HSN" : "", children: _jsx(Input, { value: l.sac, onChange: (e) => setLine(i, { sac: e.target.value }) }) }), _jsx(Field, { label: i === 0 ? "Qty" : "", children: _jsx(Input, { type: "number", min: "0", step: "any", value: l.qty, onChange: (e) => setLine(i, { qty: Number(e.target.value) }) }) }), _jsx(Field, { label: i === 0 ? "Rate (₹)" : "", children: _jsx(Input, { type: "number", min: "0", step: "0.01", value: l.rate, onChange: (e) => setLine(i, { rate: Number(e.target.value) }) }) }), _jsx(Field, { label: i === 0 ? "GST" : "", children: _jsx(Select, { className: "w-full", value: l.gstRate, onChange: (e) => setLine(i, { gstRate: Number(e.target.value) }), children: GST_RATES.map((r) => (_jsxs("option", { value: r, children: [r, "%"] }, r))) }) }), _jsx(Button, { variant: "ghost", size: "icon", className: "justify-self-end", disabled: lines.length === 1, "aria-label": "Remove item", onClick: () => setLines((ls) => ls.filter((_, j) => j !== i)), children: _jsx(X, { className: "size-4" }) })] }, i))) }), _jsx(Button, { size: "sm", variant: "ghost", className: "mt-2", icon: _jsx(Plus, { className: "size-3.5" }), onClick: () => setLines((ls) => [...ls, blankLine()]), children: "Add item" })] }), _jsxs("div", { className: "grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]", children: [_jsxs("div", { className: "grid gap-4", children: [_jsx(Field, { label: "Notes (shown on invoice)", children: _jsx(Textarea, { className: "min-h-16", value: notes, onChange: (e) => setNotes(e.target.value) }) }), _jsx(Field, { label: "Terms", children: _jsx(Textarea, { className: "min-h-16", value: terms, onChange: (e) => setTerms(e.target.value) }) })] }), _jsx(Totals, { t: { ...totals, interState } })] })] }) }));
}
function Totals({ t }) {
    const row = (label, v, strong = false) => (_jsxs("div", { className: `flex justify-between py-1 ${strong ? "border-t border-border pt-2 text-base font-semibold" : "text-sm"}`, children: [_jsx("span", { className: strong ? "" : "text-muted", children: label }), _jsx("span", { className: "tabular", children: inr(v) })] }));
    return (_jsxs(Card, { className: "self-start p-4", children: [row("Taxable value", t.subtotal), t.interState ? row("IGST", t.igst) : (_jsxs(_Fragment, { children: [row("CGST", t.cgst), row("SGST", t.sgst)] })), row("Round off", t.roundOff), row("Total", t.total, true)] }));
}
function InvoiceDrawer({ id, onClose, onEdit }) {
    const q = useInvoice(id);
    const refresh = useFinRefresh();
    const qc = useQueryClient();
    const projectName = useProjectName();
    const [pending, setPending] = useState(null);
    const [sendTo, setSendTo] = useState("");
    const [busy, setBusy] = useState(false);
    const [paying, setPaying] = useState(false);
    const inv = q.data?.invoice;
    useEffect(() => setSendTo(inv?.client.email ?? ""), [inv?.id, inv?.client.email]);
    const run = async (action, reason = "") => {
        if (!inv)
            return;
        setBusy(true);
        try {
            const r = await invoiceAction(inv.id, action, { to: sendTo, reason });
            toast.success(action === "issue" ? `Issued as ${r.number}` : action === "send" ? `Sent ${r.number} to ${r.to}` : action === "cancel" ? "Invoice cancelled" : "Draft deleted");
            setPending(null);
            if (action === "delete") {
                onClose();
                qc.removeQueries({ queryKey: ["fin", "invoice", inv.id] });
            }
            await refresh();
        }
        catch (err) {
            toast.error(finError(err));
        }
        finally {
            setBusy(false);
        }
    };
    const open = inv && (inv.status === "issued" || inv.status === "partial");
    return (_jsxs(Drawer, { open: !!id, onClose: onClose, width: "max-w-2xl", title: inv ? (inv.number ?? "Draft invoice") : "Invoice", subtitle: inv ? `${inv.client.name} · ${projectName(inv.projectId)}` : undefined, actions: inv && _jsx(InvoiceBadge, { invoice: inv }), children: [q.error ? (_jsx(ErrorState, { error: q.error, onRetry: () => q.refetch() })) : !inv ? (_jsx(Skeleton, { className: "h-96 rounded-2xl" })) : (_jsxs("div", { className: "space-y-5", children: [_jsxs("div", { className: "flex flex-wrap gap-2", children: [inv.status === "draft" && (_jsxs(_Fragment, { children: [_jsx(Button, { size: "sm", icon: _jsx(Pencil, { className: "size-3.5" }), onClick: () => onEdit(inv), children: "Edit" }), _jsx(Button, { size: "sm", variant: "primary", icon: _jsx(FileText, { className: "size-3.5" }), onClick: () => setPending("issue"), children: "Issue" })] })), inv.status !== "cancelled" && (_jsx(Button, { size: "sm", variant: inv.status === "draft" ? undefined : "primary", icon: _jsx(Send, { className: "size-3.5" }), onClick: () => setPending("send"), children: inv.sentAt ? "Send again" : inv.status === "draft" ? "Issue & send" : "Send" })), open && (_jsx(Button, { size: "sm", icon: _jsx(IndianRupee, { className: "size-3.5" }), onClick: () => setPaying(true), children: "Record payment" })), _jsx(Button, { size: "sm", icon: _jsx(Printer, { className: "size-3.5" }), onClick: () => window.open(printUrl(inv.id), "_blank"), children: "Print / PDF" }), inv.status === "draft" ? (_jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(Trash2, { className: "size-3.5" }), onClick: () => setPending("delete"), children: "Delete" })) : (inv.status !== "cancelled" &&
                                inv.paid === 0 && (_jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(Ban, { className: "size-3.5" }), onClick: () => setPending("cancel"), children: "Cancel invoice" })))] }), _jsxs("div", { className: "grid grid-cols-2 gap-4 rounded-xl border border-border p-4 sm:grid-cols-4", children: [_jsxs("div", { children: [_jsx("p", { className: "text-[11px] text-muted uppercase", children: "Total" }), _jsx("p", { className: "text-lg font-semibold tabular", children: inr(inv.total) })] }), _jsxs("div", { children: [_jsx("p", { className: "text-[11px] text-muted uppercase", children: "Paid" }), _jsx("p", { className: "text-lg font-semibold text-emerald-600 tabular dark:text-emerald-400", children: inr(inv.paid) })] }), _jsxs("div", { children: [_jsx("p", { className: "text-[11px] text-muted uppercase", children: "Balance" }), _jsx("p", { className: `text-lg font-semibold tabular ${inv.overdue ? "text-rose-600 dark:text-rose-400" : ""}`, children: inr(inv.status === "cancelled" ? 0 : inv.balance) })] }), _jsxs("div", { children: [_jsx("p", { className: "text-[11px] text-muted uppercase", children: "Due" }), _jsx("p", { className: "text-sm font-medium", children: fmtDate(inv.dueDate) })] })] }), _jsxs("div", { className: "rounded-lg border border-border px-4 py-1", children: [_jsx(KV, { label: "Invoice date", children: fmtDate(inv.date) }), _jsx(KV, { label: "Bill to", children: _jsxs("span", { className: "text-right", children: [inv.client.name, inv.client.gstin && _jsx("span", { className: "block font-mono text-[11px] text-muted", children: inv.client.gstin })] }) }), _jsx(KV, { label: "Tax", children: inv.interState ? "IGST (other state)" : "CGST + SGST" }), inv.period && _jsx(KV, { label: "Billing period", children: inv.period }), inv.sentAt && _jsx(KV, { label: "Last sent", children: `${new Date(inv.sentAt).toLocaleString("en-IN")} → ${inv.sentTo ?? ""}` }), inv.cancelReason && _jsx(KV, { label: "Cancel reason", children: inv.cancelReason })] }), _jsx("div", { className: "overflow-x-auto rounded-lg border border-border", children: _jsxs("table", { className: "w-full text-sm", children: [_jsx("thead", { children: _jsxs("tr", { className: "bg-surface-2/60 text-left text-[11px] text-muted uppercase", children: [_jsx("th", { className: "px-3 py-2", children: "Item" }), _jsx("th", { className: "px-3 py-2 text-right", children: "Qty" }), _jsx("th", { className: "px-3 py-2 text-right", children: "Rate" }), _jsx("th", { className: "px-3 py-2 text-right", children: "GST" }), _jsx("th", { className: "px-3 py-2 text-right", children: "Amount" })] }) }), _jsx("tbody", { className: "divide-y divide-border", children: inv.lines.map((l, i) => (_jsxs("tr", { children: [_jsxs("td", { className: "px-3 py-2", children: [l.description, l.sac && _jsxs("span", { className: "block text-[11px] text-muted", children: ["SAC ", l.sac] })] }), _jsx("td", { className: "px-3 py-2 text-right tabular", children: l.qty }), _jsx("td", { className: "px-3 py-2 text-right whitespace-nowrap tabular", children: inr(l.rate) }), _jsxs("td", { className: "px-3 py-2 text-right tabular", children: [l.gstRate, "%"] }), _jsx("td", { className: "px-3 py-2 text-right whitespace-nowrap tabular", children: inr(l.taxable) })] }, i))) })] }) }), _jsx("div", { className: "ml-auto max-w-xs", children: _jsx(Totals, { t: inv }) }), _jsxs("div", { children: [_jsx("p", { className: "mb-2 text-sm font-semibold", children: "Payments" }), q.data.receipts.length === 0 ? (_jsx("p", { className: "text-sm text-muted", children: "No payments recorded." })) : (_jsx("ul", { className: "divide-y divide-border rounded-lg border border-border", children: q.data.receipts.map((r) => (_jsxs("li", { className: `flex items-center justify-between gap-3 px-3 py-2 text-sm ${r.status === "cancelled" ? "opacity-50" : ""}`, children: [_jsxs("span", { children: [_jsx("span", { className: "font-mono text-xs", children: r.number }), " \u00B7 ", fmtDate(r.date), " \u00B7 ", r.mode.toUpperCase(), r.reference && _jsxs("span", { className: "text-muted", children: [" \u00B7 ", r.reference] }), r.status === "cancelled" && _jsx("span", { className: "text-rose-600", children: " \u00B7 cancelled" })] }), _jsx("span", { className: "font-medium tabular", children: inr(r.amount) })] }, r.id))) }))] })] })), _jsx(ConfirmDialog, { open: pending === "issue" || pending === "delete", onClose: () => setPending(null), onConfirm: () => run(pending), loading: busy, tone: pending === "delete" ? "danger" : "primary", title: pending === "delete" ? "Delete this draft?" : "Issue this invoice?", description: pending === "delete"
                    ? "The draft is removed. Issued invoices are never deleted, only cancelled."
                    : "It gets the next invoice number and can no longer be edited. To change it later you cancel it and create a new one.", confirmLabel: pending === "delete" ? "Delete draft" : "Issue invoice" }), _jsx(ConfirmDialog, { open: pending === "cancel", onClose: () => setPending(null), onConfirm: (reason) => run("cancel", reason), loading: busy, tone: "danger", withReason: true, reasonPlaceholder: "Why is it cancelled?", title: "Cancel this invoice?", description: "The number stays in the series, marked cancelled. It no longer counts as outstanding.", confirmLabel: "Cancel invoice" }), _jsx(Modal, { open: pending === "send", onClose: () => setPending(null), title: inv?.status === "draft" ? "Issue and email invoice" : "Email invoice", description: "The client gets the invoice in the email body. Replies go to your company email.", footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: () => setPending(null), children: "Cancel" }), _jsx(Button, { variant: "primary", loading: busy, icon: _jsx(Mail, { className: "size-4" }), disabled: !sendTo.trim(), onClick: () => run("send"), children: "Send" })] }), children: _jsx(Field, { label: "Send to", children: _jsx(Input, { type: "email", value: sendTo, onChange: (e) => setSendTo(e.target.value) }) }) }), inv && _jsx(ReceiptModal, { open: paying, onClose: () => setPaying(false), invoice: inv })] }));
}
