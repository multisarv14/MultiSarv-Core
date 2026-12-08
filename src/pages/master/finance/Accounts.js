import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ArrowDownLeft, ArrowUpRight, Download, Landmark, Pencil, Plus, Scale, Trash2, Wallet } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { deleteEntry, finError, fmtDate, inr, saveAccount, saveEntry, todayIso, useAccounts, useEntries, useFinRefresh, useSummary, } from "@/api/fin";
import { DataTable, ErrorState, PageHeader, StatCard } from "@/components/ui/data";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { Badge, Button, Card, EmptyState, Input, Segmented, Select, Skeleton, Textarea, Toggle } from "@/components/ui/primitives";
import { useProjects } from "@/context/projects";
import { downloadCsv } from "@/lib/utils";
import { Field, ProjectSelect, useProjectName } from "./shared";
const INCOME_CATS = ["Sales / Invoice receipts", "Other income", "Interest", "Investment / Capital", "Refund received"];
const EXPENSE_CATS = ["Salaries", "Cloud & hosting", "Software subscriptions", "Rent", "Marketing", "Travel", "Professional fees", "Taxes & GST paid", "Bank charges", "Office & admin", "Other expense"];
export function Accounts() {
    const [params, setParams] = useSearchParams();
    const tab = params.get("tab") || "overview";
    const setTab = (t) => setParams(t === "overview" ? {} : { tab: t }, { replace: true });
    const [entry, setEntry] = useState(null);
    const [account, setAccount] = useState(null);
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Accounts", description: "Income, expenses and bank / cash balances across all projects. Receipts post here automatically.", actions: tab === "accounts" ? (_jsx(Button, { variant: "primary", icon: _jsx(Plus, { className: "size-4" }), onClick: () => setAccount("new"), children: "New account" })) : (_jsxs(_Fragment, { children: [_jsx(Button, { icon: _jsx(ArrowUpRight, { className: "size-4" }), onClick: () => setEntry("expense"), children: "Add expense" }), _jsx(Button, { variant: "primary", icon: _jsx(ArrowDownLeft, { className: "size-4" }), onClick: () => setEntry("income"), children: "Add income" })] })) }), _jsx(Segmented, { className: "mb-4", value: tab, onChange: setTab, options: [
                    { value: "overview", label: "Profit & loss" },
                    { value: "ledger", label: "Ledger" },
                    { value: "accounts", label: "Bank & cash" },
                ] }), tab === "overview" ? _jsx(Overview, {}) : tab === "ledger" ? _jsx(Ledger, { onEdit: setEntry }) : _jsx(AccountList, { onEdit: setAccount }), _jsx(EntryModal, { entry: typeof entry === "object" ? entry : null, type: typeof entry === "string" ? entry : undefined, open: !!entry, onClose: () => setEntry(null) }), _jsx(AccountModal, { account: account === "new" ? null : account, open: !!account, onClose: () => setAccount(null) })] }));
}
// ── Profit & loss ────────────────────────────────────────────────────
function Overview() {
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const s = useSummary(from || undefined, to || undefined);
    const accounts = useAccounts();
    const projects = useProjects();
    const projectName = useProjectName();
    const d = s.data;
    const totals = useMemo(() => {
        const ps = Object.values(d?.projects ?? {});
        const income = ps.reduce((a, p) => a + p.income, 0);
        const expense = ps.reduce((a, p) => a + p.expense, 0);
        return { income, expense, net: income - expense };
    }, [d]);
    const cash = (accounts.data ?? []).reduce((a, x) => a + x.balance, 0);
    const projectRows = [...projects.map((p) => p.id), ""].filter((id) => d?.projects[id]).map((id) => ({ id, ...d.projects[id] }));
    if (s.error)
        return _jsx(ErrorState, { error: s.error, onRetry: () => s.refetch() });
    return (_jsxs("div", { className: "space-y-5", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2 text-xs text-muted", children: [_jsx("span", { children: "Period" }), _jsx(Input, { type: "date", className: "w-38", value: from || d?.from || "", onChange: (e) => setFrom(e.target.value), "aria-label": "From" }), _jsx("span", { children: "\u2013" }), _jsx(Input, { type: "date", className: "w-38", value: to || d?.to || "", onChange: (e) => setTo(e.target.value), "aria-label": "To" }), _jsx("span", { children: "(default: this financial year)" }), d && (_jsx(Button, { size: "sm", className: "ml-auto", icon: _jsx(Download, { className: "size-3.5" }), onClick: () => downloadCsv(`pnl-${d.from}-to-${d.to}.csv`, d.months.map((m) => ({ month: m.month, income: m.income, expense: m.expense, net: m.net }))), children: "Monthly CSV" }))] }), _jsxs("div", { className: "grid grid-cols-2 gap-3 lg:grid-cols-4", children: [_jsx(StatCard, { index: 0, tone: "green", label: "Income", value: inr(totals.income), icon: _jsx(ArrowDownLeft, { className: "size-4" }), loading: s.isLoading }), _jsx(StatCard, { index: 1, tone: "red", label: "Expenses", value: inr(totals.expense), icon: _jsx(ArrowUpRight, { className: "size-4" }), loading: s.isLoading }), _jsx(StatCard, { index: 2, tone: totals.net >= 0 ? "blue" : "amber", label: totals.net >= 0 ? "Net profit" : "Net loss", value: inr(Math.abs(totals.net)), icon: _jsx(Scale, { className: "size-4" }), loading: s.isLoading }), _jsx(StatCard, { index: 3, label: "Bank & cash balance", value: inr(cash), icon: _jsx(Landmark, { className: "size-4" }), loading: accounts.isLoading })] }), _jsxs("div", { className: "grid gap-5 lg:grid-cols-2", children: [_jsxs(Card, { className: "overflow-hidden", children: [_jsx("p", { className: "border-b border-border px-4 py-3 text-sm font-semibold", children: "Profit & loss by project" }), s.isLoading ? (_jsx(Skeleton, { className: "m-4 h-40" })) : projectRows.length === 0 ? (_jsx(EmptyState, { title: "No entries in this period" })) : (_jsx("div", { className: "table-scroll overflow-x-auto", children: _jsxs("table", { className: "w-full text-sm", children: [_jsx("thead", { children: _jsxs("tr", { className: "bg-surface-2/60 text-left text-[11px] text-muted uppercase", children: [_jsx("th", { className: "px-4 py-2", children: "Project" }), _jsx("th", { className: "px-4 py-2 text-right", children: "Income" }), _jsx("th", { className: "px-4 py-2 text-right", children: "Expense" }), _jsx("th", { className: "px-4 py-2 text-right", children: "Net" })] }) }), _jsx("tbody", { className: "divide-y divide-border", children: projectRows.map((p) => (_jsxs("tr", { children: [_jsx("td", { className: "px-4 py-2 font-medium whitespace-nowrap", children: projectName(p.id) }), _jsx("td", { className: "px-4 py-2 text-right whitespace-nowrap tabular", children: inr(p.income) }), _jsx("td", { className: "px-4 py-2 text-right whitespace-nowrap tabular", children: inr(p.expense) }), _jsx("td", { className: `px-4 py-2 text-right font-medium whitespace-nowrap tabular ${p.income - p.expense < 0 ? "text-rose-600 dark:text-rose-400" : ""}`, children: inr(p.income - p.expense) })] }, p.id || "general"))) })] }) }))] }), _jsxs(Card, { className: "overflow-hidden", children: [_jsx("p", { className: "border-b border-border px-4 py-3 text-sm font-semibold", children: "Month by month" }), s.isLoading ? (_jsx(Skeleton, { className: "m-4 h-40" })) : !d?.months.length ? (_jsx(EmptyState, { title: "No entries in this period" })) : (_jsx("div", { className: "table-scroll overflow-x-auto", children: _jsxs("table", { className: "w-full text-sm", children: [_jsx("thead", { children: _jsxs("tr", { className: "bg-surface-2/60 text-left text-[11px] text-muted uppercase", children: [_jsx("th", { className: "px-4 py-2", children: "Month" }), _jsx("th", { className: "px-4 py-2 text-right", children: "Income" }), _jsx("th", { className: "px-4 py-2 text-right", children: "Expense" }), _jsx("th", { className: "px-4 py-2 text-right", children: "Net" })] }) }), _jsx("tbody", { className: "divide-y divide-border", children: d.months.map((m) => (_jsxs("tr", { children: [_jsx("td", { className: "px-4 py-2 whitespace-nowrap", children: new Date(`${m.month}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short", year: "numeric" }) }), _jsx("td", { className: "px-4 py-2 text-right whitespace-nowrap tabular", children: inr(m.income) }), _jsx("td", { className: "px-4 py-2 text-right whitespace-nowrap tabular", children: inr(m.expense) }), _jsx("td", { className: `px-4 py-2 text-right font-medium whitespace-nowrap tabular ${m.net < 0 ? "text-rose-600 dark:text-rose-400" : ""}`, children: inr(m.net) })] }, m.month))) })] }) }))] })] }), !!d?.categories.length && (_jsxs(Card, { className: "p-4", children: [_jsx("p", { className: "mb-3 text-sm font-semibold", children: "By category" }), _jsx("div", { className: "grid gap-x-8 gap-y-1 sm:grid-cols-2", children: d.categories
                            .sort((a, b) => b.amount - a.amount)
                            .map((c) => (_jsxs("div", { className: "flex justify-between border-b border-border/60 py-1.5 text-sm", children: [_jsxs("span", { children: [_jsx(Badge, { tone: c.type === "income" ? "green" : "red", children: c.type === "income" ? "In" : "Out" }), " ", c.category] }), _jsx("span", { className: "tabular", children: inr(c.amount) })] }, `${c.type}:${c.category}`))) })] }))] }));
}
// ── Ledger ───────────────────────────────────────────────────────────
function Ledger({ onEdit }) {
    const list = useEntries();
    const accounts = useAccounts();
    const refresh = useFinRefresh();
    const projectName = useProjectName();
    const [accountId, setAccountId] = useState("");
    const [project, setProject] = useState("");
    const [type, setType] = useState("");
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [q, setQ] = useState("");
    const [deleting, setDeleting] = useState(null);
    const [busy, setBusy] = useState(false);
    const accName = (id) => accounts.data?.find((a) => a.id === id)?.name ?? "—";
    // Ekach account nivadla ki running balance (opening + jasjase entries).
    const rows = useMemo(() => {
        const term = q.trim().toLowerCase();
        const filtered = (list.data ?? []).filter((e) => (!accountId || e.accountId === accountId) &&
            (!project || e.projectId === project) &&
            (!type || e.type === type) &&
            (!from || e.date >= from) &&
            (!to || e.date <= to) &&
            (!term || [e.category, e.description, e.reference].some((v) => v?.toLowerCase().includes(term))));
        if (!accountId)
            return filtered.map((e) => ({ ...e, running: null }));
        const acc = accounts.data?.find((a) => a.id === accountId);
        let bal = acc?.opening ?? 0;
        const asc = (list.data ?? []).filter((e) => e.accountId === accountId).sort((a, b) => a.date.localeCompare(b.date) || String(a.createdAt).localeCompare(String(b.createdAt)));
        const running = new Map();
        for (const e of asc) {
            bal += e.type === "income" ? e.amount : -e.amount;
            running.set(e.id, Math.round(bal * 100) / 100);
        }
        return filtered.map((e) => ({ ...e, running: running.get(e.id) ?? null }));
    }, [list.data, accounts.data, accountId, project, type, from, to, q]);
    const remove = async () => {
        if (!deleting)
            return;
        setBusy(true);
        try {
            await deleteEntry(deleting.id);
            toast.success("Entry deleted");
            setDeleting(null);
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
        { key: "date", header: "Date", sticky: true, cell: (e) => _jsx("span", { className: "text-xs whitespace-nowrap", children: fmtDate(e.date) }) },
        {
            key: "desc",
            header: "Details",
            cell: (e) => (_jsxs("div", { className: "min-w-48", children: [_jsx("p", { className: "truncate font-medium", children: e.category }), _jsx("p", { className: "truncate text-[11px] text-muted", children: [e.description, projectName(e.projectId), e.reference].filter(Boolean).join(" · ") })] })),
        },
        { key: "account", header: "Account", hideSm: true, cell: (e) => _jsx("span", { className: "text-xs whitespace-nowrap", children: accName(e.accountId) }) },
        {
            key: "in",
            header: "In",
            className: "text-right",
            cell: (e) => (e.type === "income" ? _jsx("span", { className: "whitespace-nowrap text-emerald-600 tabular dark:text-emerald-400", children: inr(e.amount) }) : null),
        },
        {
            key: "out",
            header: "Out",
            className: "text-right",
            cell: (e) => (e.type === "expense" ? _jsx("span", { className: "whitespace-nowrap text-rose-600 tabular dark:text-rose-400", children: inr(e.amount) }) : null),
        },
        ...(accountId ? [{ key: "bal", header: "Balance", className: "text-right", cell: (e) => _jsx("span", { className: "whitespace-nowrap tabular", children: inr(e.running) }) }] : []),
        {
            key: "act",
            header: "",
            className: "text-right",
            cell: (e) => e.source === "receipt" ? (_jsx(Badge, { tone: "blue", children: "Receipt" })) : (_jsxs("div", { className: "flex justify-end gap-1", onClick: (ev) => ev.stopPropagation(), children: [_jsx(Button, { size: "icon", variant: "ghost", className: "size-8", title: "Edit", onClick: () => onEdit(e), children: _jsx(Pencil, { className: "size-4" }) }), _jsx(Button, { size: "icon", variant: "ghost", className: "size-8", title: "Delete", onClick: () => setDeleting(e), children: _jsx(Trash2, { className: "size-4" }) })] })),
        },
    ];
    if (list.error)
        return _jsx(ErrorState, { error: list.error, onRetry: () => list.refetch() });
    const inSum = rows.filter((r) => r.type === "income").reduce((a, r) => a + r.amount, 0);
    const outSum = rows.filter((r) => r.type === "expense").reduce((a, r) => a + r.amount, 0);
    return (_jsxs(_Fragment, { children: [_jsxs("div", { className: "mb-3 flex flex-wrap items-center gap-2", children: [_jsx("div", { className: "w-full sm:w-56", children: _jsx(Input, { value: q, placeholder: "Search category, details, ref", onChange: (e) => setQ(e.target.value) }) }), _jsxs(Select, { className: "w-full sm:w-auto", value: accountId, onChange: (e) => setAccountId(e.target.value), "aria-label": "Account", children: [_jsx("option", { value: "", children: "All accounts" }), (accounts.data ?? []).map((a) => (_jsx("option", { value: a.id, children: a.name }, a.id)))] }), _jsx(ProjectSelect, { className: "w-full sm:w-auto", value: project, onChange: setProject, allLabel: "All projects" }), _jsxs(Select, { className: "w-full sm:w-auto", value: type, onChange: (e) => setType(e.target.value), "aria-label": "Type", children: [_jsx("option", { value: "", children: "Income & expense" }), _jsx("option", { value: "income", children: "Income" }), _jsx("option", { value: "expense", children: "Expense" })] }), _jsxs("div", { className: "flex w-full items-center gap-1.5 text-xs text-muted sm:w-auto", children: [_jsx(Input, { type: "date", className: "min-w-0 flex-1 sm:w-38 sm:flex-none", value: from, onChange: (e) => setFrom(e.target.value), "aria-label": "From" }), _jsx("span", { children: "\u2013" }), _jsx(Input, { type: "date", className: "min-w-0 flex-1 sm:w-38 sm:flex-none", value: to, onChange: (e) => setTo(e.target.value), "aria-label": "To" })] }), _jsx(Button, { size: "sm", className: "ml-auto", icon: _jsx(Download, { className: "size-3.5" }), disabled: !rows.length, onClick: () => downloadCsv("ledger.csv", rows.map((e) => ({
                            date: e.date,
                            type: e.type,
                            category: e.category,
                            description: e.description,
                            project: projectName(e.projectId),
                            account: accName(e.accountId),
                            reference: e.reference ?? "",
                            in: e.type === "income" ? e.amount : "",
                            out: e.type === "expense" ? e.amount : "",
                            ...(accountId ? { balance: e.running ?? "" } : {}),
                            source: e.source,
                        }))), children: "CSV" })] }), _jsxs("p", { className: "mb-2 text-xs text-muted", children: ["In ", inr(inSum), " \u00B7 Out ", inr(outSum), " \u00B7 Net ", inr(inSum - outSum), !accountId && " — pick one account to see its running balance"] }), _jsx(DataTable, { columns: columns, rows: rows, rowKey: (e) => e.id, loading: list.isLoading, card: (e) => (_jsxs("div", { className: "flex items-start justify-between gap-3", children: [_jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "truncate text-sm font-medium", children: e.category }), _jsxs("p", { className: "truncate text-xs text-muted", children: [fmtDate(e.date), " \u00B7 ", accName(e.accountId)] })] }), _jsxs("span", { className: `shrink-0 font-semibold tabular ${e.type === "income" ? "text-emerald-600" : "text-rose-600"}`, children: [e.type === "income" ? "+" : "−", inr(e.amount)] })] })), onRowClick: (e) => e.source === "manual" && onEdit(e), empty: _jsx(EmptyState, { icon: _jsx(Wallet, { className: "size-5" }), title: "No entries", description: "Add income or expenses, or record receipts with a deposit account." }) }), _jsx(ConfirmDialog, { open: !!deleting, onClose: () => setDeleting(null), onConfirm: remove, loading: busy, tone: "danger", title: "Delete this entry?", description: deleting ? `${deleting.category} · ${inr(deleting.amount)} on ${fmtDate(deleting.date)}. It is recorded in the activity log.` : undefined, confirmLabel: "Delete" })] }));
}
function EntryModal({ entry, type, open, onClose }) {
    const refresh = useFinRefresh();
    const accounts = useAccounts();
    const active = (accounts.data ?? []).filter((a) => a.active || a.id === entry?.accountId);
    const [f, setF] = useState({ type: "expense", date: todayIso(), amount: "", accountId: "", projectId: "", category: "", description: "", reference: "" });
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (!open)
            return;
        setF(entry
            ? { ...entry, amount: String(entry.amount), reference: entry.reference ?? "" }
            : { type: type ?? "expense", date: todayIso(), amount: "", accountId: active.length === 1 ? active[0].id : "", projectId: "", category: "", description: "", reference: "" });
    }, [open, entry, type]); // eslint-disable-line react-hooks/exhaustive-deps
    const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
    const cats = f.type === "income" ? INCOME_CATS : EXPENSE_CATS;
    const save = async () => {
        setBusy(true);
        try {
            await saveEntry(entry?.id ?? null, { ...f, amount: Number(f.amount) });
            toast.success(entry ? "Entry updated" : f.type === "income" ? "Income added" : "Expense added");
            await refresh();
            onClose();
        }
        catch (err) {
            toast.error(finError(err));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsx(Modal, { open: open, onClose: onClose, title: entry ? "Edit entry" : f.type === "income" ? "Add income" : "Add expense", footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, children: "Cancel" }), _jsx(Button, { variant: "primary", loading: busy, disabled: !f.accountId || !f.category.trim() || !(Number(f.amount) > 0), onClick: save, children: "Save" })] }), children: accounts.data && active.length === 0 ? (_jsx("p", { className: "text-sm text-muted", children: "Add a bank or cash account first (Accounts \u2192 Bank & cash)." })) : (_jsxs("div", { className: "grid gap-4 sm:grid-cols-2", children: [_jsx(Segmented, { className: "sm:col-span-2", value: f.type, onChange: (v) => setF((x) => ({ ...x, type: v, category: "" })), options: [
                        { value: "income", label: "Income" },
                        { value: "expense", label: "Expense" },
                    ] }), _jsx(Field, { label: "Amount (\u20B9) *", children: _jsx(Input, { type: "number", min: "0", step: "0.01", value: f.amount, onChange: (e) => set("amount", e.target.value), autoFocus: true }) }), _jsx(Field, { label: "Date *", children: _jsx(Input, { type: "date", value: f.date, onChange: (e) => set("date", e.target.value) }) }), _jsxs(Field, { label: "Category *", children: [_jsx(Input, { list: "fin-cats", value: f.category, placeholder: "Pick or type", onChange: (e) => set("category", e.target.value) }), _jsx("datalist", { id: "fin-cats", children: cats.map((c) => (_jsx("option", { value: c }, c))) })] }), _jsx(Field, { label: f.type === "income" ? "Received in *" : "Paid from *", children: _jsxs(Select, { className: "w-full", value: f.accountId, onChange: (e) => set("accountId", e.target.value), children: [_jsx("option", { value: "", children: "Select account\u2026" }), active.map((a) => (_jsx("option", { value: a.id, children: a.name }, a.id)))] }) }), _jsx(Field, { label: "Project", children: _jsx(ProjectSelect, { className: "w-full", value: f.projectId, onChange: (v) => set("projectId", v) }) }), _jsx(Field, { label: "Reference", hint: "bill no. / UTR", children: _jsx(Input, { value: f.reference, onChange: (e) => set("reference", e.target.value) }) }), _jsx(Field, { label: "Details", className: "sm:col-span-2", children: _jsx(Textarea, { className: "min-h-16", value: f.description, onChange: (e) => set("description", e.target.value) }) })] })) }));
}
// ── Bank & cash ──────────────────────────────────────────────────────
const TYPE_LABEL = { bank: "Bank", cash: "Cash", upi: "UPI / wallet", other: "Other" };
function AccountList({ onEdit }) {
    const list = useAccounts();
    if (list.error)
        return _jsx(ErrorState, { error: list.error, onRetry: () => list.refetch() });
    if (list.isLoading)
        return _jsx(Skeleton, { className: "h-40 rounded-2xl" });
    if (!list.data?.length)
        return (_jsx(Card, { children: _jsx(EmptyState, { icon: _jsx(Landmark, { className: "size-5" }), title: "No accounts yet", description: "Add your bank accounts and cash so receipts and expenses have somewhere to go." }) }));
    return (_jsx("div", { className: "grid gap-3 sm:grid-cols-2 lg:grid-cols-3", children: list.data.map((a) => (_jsx("button", { type: "button", onClick: () => onEdit(a), className: "text-left", children: _jsxs(Card, { className: `p-4 transition hover:border-accent/40 ${a.active ? "" : "opacity-60"}`, children: [_jsxs("div", { className: "flex items-center justify-between gap-2", children: [_jsx("p", { className: "truncate font-semibold", children: a.name }), _jsx(Badge, { children: TYPE_LABEL[a.type] })] }), a.number && _jsx("p", { className: "mt-0.5 font-mono text-[11px] text-muted", children: a.number }), _jsx("p", { className: `mt-3 text-xl font-semibold tabular ${a.balance < 0 ? "text-rose-600" : ""}`, children: inr(a.balance) }), _jsxs("p", { className: "text-[11px] text-muted", children: ["Opening ", inr(a.opening), a.openingDate && ` on ${fmtDate(a.openingDate)}`] })] }) }, a.id))) }));
}
function AccountModal({ account, open, onClose }) {
    const refresh = useFinRefresh();
    const [f, setF] = useState({ name: "", type: "bank", number: "", opening: "0", openingDate: todayIso(), active: true });
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (open)
            setF(account ? { ...account, opening: String(account.opening), openingDate: account.openingDate ?? "" } : { name: "", type: "bank", number: "", opening: "0", openingDate: todayIso(), active: true });
    }, [open, account]);
    const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
    const save = async () => {
        setBusy(true);
        try {
            await saveAccount(account?.id ?? null, { ...f, opening: Number(f.opening) });
            toast.success(account ? "Account updated" : "Account added");
            await refresh();
            onClose();
        }
        catch (err) {
            toast.error(finError(err));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsx(Modal, { open: open, onClose: onClose, title: account ? "Edit account" : "New bank / cash account", footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, children: "Cancel" }), _jsx(Button, { variant: "primary", loading: busy, disabled: !f.name.trim(), onClick: save, children: "Save" })] }), children: _jsxs("div", { className: "grid gap-4 sm:grid-cols-2", children: [_jsx(Field, { label: "Name *", className: "sm:col-span-2", children: _jsx(Input, { value: f.name, placeholder: "e.g. HDFC Current A/c", onChange: (e) => set("name", e.target.value), autoFocus: true }) }), _jsx(Field, { label: "Type", children: _jsx(Select, { className: "w-full", value: f.type, onChange: (e) => set("type", e.target.value), children: Object.entries(TYPE_LABEL).map(([v, l]) => (_jsx("option", { value: v, children: l }, v))) }) }), _jsx(Field, { label: "Account no. (last digits)", children: _jsx(Input, { value: f.number, onChange: (e) => set("number", e.target.value) }) }), _jsx(Field, { label: "Opening balance (\u20B9)", children: _jsx(Input, { type: "number", step: "0.01", value: f.opening, onChange: (e) => set("opening", e.target.value) }) }), _jsx(Field, { label: "As on", children: _jsx(Input, { type: "date", value: f.openingDate, onChange: (e) => set("openingDate", e.target.value) }) }), account && (_jsxs("label", { className: "flex items-center gap-2 text-sm sm:col-span-2", children: [_jsx(Toggle, { size: "sm", checked: f.active, onChange: (v) => set("active", v) }), " Active (shown when recording entries)"] }))] }) }));
}
