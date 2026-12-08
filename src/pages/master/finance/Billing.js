import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { CalendarClock, CreditCard, FilePlus2, Pencil, Plus, Receipt, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { CYCLE_LABEL, finError, fmtDate, generateInvoice, GST_RATES, inr, savePlan, stateName, todayIso, useClients, useFinRefresh, usePlans, useSummary, } from "@/api/fin";
import { DataTable, ErrorState, PageHeader, StatCard } from "@/components/ui/data";
import { Modal } from "@/components/ui/overlay";
import { Badge, Button, EmptyState, Input, Segmented, Select, Textarea } from "@/components/ui/primitives";
import { useProjects } from "@/context/projects";
import { ClientModal, ClientSelect, Field, ProjectSelect, useProjectName } from "./shared";
/** Project cha billing status: overdue > due > active > none. */
function statusOf(p) {
    if (!p)
        return { label: "No billing", tone: "neutral" };
    if (p.overdue > 0)
        return { label: "Overdue", tone: "red" };
    if (p.due > 0 || p.outstanding > 0)
        return { label: "Due", tone: "amber" };
    if (p.plans > 0)
        return { label: "Active", tone: "green" };
    return { label: "No billing", tone: "neutral" };
}
export function Billing() {
    const [params, setParams] = useSearchParams();
    const tab = params.get("tab") || "overview";
    const setTab = (t) => setParams(t === "overview" ? {} : { tab: t }, { replace: true });
    const plans = usePlans();
    const [editing, setEditing] = useState(null);
    const [client, setClient] = useState(null);
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Billing", description: "Plans and subscriptions for every project, their billing status, and the clients you bill.", actions: _jsx(Button, { variant: "primary", icon: _jsx(Plus, { className: "size-4" }), onClick: () => (tab === "clients" ? setClient("new") : setEditing("new")), children: tab === "clients" ? "New client" : "New plan" }) }), _jsx(Segmented, { className: "mb-4", value: tab, onChange: setTab, options: [
                    { value: "overview", label: "By project" },
                    { value: "plans", label: "Plans", count: plans.data?.filter((p) => p.status === "active").length },
                    { value: "clients", label: "Clients" },
                ] }), tab === "overview" ? _jsx(Overview, {}) : tab === "plans" ? _jsx(Plans, { onEdit: setEditing }) : _jsx(Clients, { onEdit: setClient }), _jsx(PlanModal, { plan: editing === "new" ? null : editing, open: !!editing, onClose: () => setEditing(null) }), _jsx(ClientModal, { open: !!client, client: client === "new" ? null : client, onClose: () => setClient(null) })] }));
}
// ── By project ───────────────────────────────────────────────────────
function Overview() {
    const s = useSummary();
    const projects = useProjects();
    const navigate = useNavigate();
    const data = s.data?.projects ?? {};
    const rows = [...projects.map((p) => ({ id: p.id, name: p.name })), ...(data[""] ? [{ id: "", name: "General (no project)" }] : [])];
    const totals = Object.values(data).reduce((a, p) => ({ outstanding: a.outstanding + p.outstanding, overdue: a.overdue + p.overdue, invoiced: a.invoiced + p.invoiced, due: a.due + p.due }), { outstanding: 0, overdue: 0, invoiced: 0, due: 0 });
    const columns = [
        { key: "name", header: "Project", sticky: true, cell: (r) => _jsx("span", { className: "font-medium whitespace-nowrap", children: r.name }) },
        {
            key: "status",
            header: "Status",
            cell: (r) => {
                const st = statusOf(data[r.id]);
                return (_jsx(Badge, { tone: st.tone, dot: true, children: st.label }));
            },
        },
        { key: "plans", header: "Active plans", hideSm: true, className: "text-right", cell: (r) => _jsx("span", { className: "tabular", children: data[r.id]?.plans ?? 0 }) },
        { key: "invoiced", header: "Invoiced (FY)", hideSm: true, className: "text-right", cell: (r) => _jsx("span", { className: "whitespace-nowrap tabular", children: inr(data[r.id]?.invoiced) }) },
        { key: "outstanding", header: "Outstanding", className: "text-right", cell: (r) => _jsx("span", { className: "font-medium whitespace-nowrap tabular", children: inr(data[r.id]?.outstanding) }) },
        {
            key: "overdue",
            header: "Overdue",
            className: "text-right",
            cell: (r) => _jsx("span", { className: `whitespace-nowrap tabular ${data[r.id]?.overdue ? "text-rose-600 dark:text-rose-400" : "text-muted"}`, children: inr(data[r.id]?.overdue) }),
        },
    ];
    if (s.error)
        return _jsx(ErrorState, { error: s.error, onRetry: () => s.refetch() });
    return (_jsxs(_Fragment, { children: [_jsxs("div", { className: "mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4", children: [_jsx(StatCard, { index: 0, label: "Outstanding", value: inr(totals.outstanding), icon: _jsx(CreditCard, { className: "size-4" }), loading: s.isLoading, onClick: () => navigate("/invoicing") }), _jsx(StatCard, { index: 1, tone: "red", label: "Overdue", value: inr(totals.overdue), icon: _jsx(CalendarClock, { className: "size-4" }), loading: s.isLoading, onClick: () => navigate("/invoicing") }), _jsx(StatCard, { index: 2, tone: "green", label: "Invoiced this FY", value: inr(totals.invoiced), icon: _jsx(Receipt, { className: "size-4" }), loading: s.isLoading }), _jsx(StatCard, { index: 3, tone: "amber", label: "Plans due to bill", value: String(totals.due), icon: _jsx(FilePlus2, { className: "size-4" }), loading: s.isLoading })] }), _jsx(DataTable, { columns: columns, rows: rows, rowKey: (r) => r.id || "general", loading: s.isLoading }), _jsxs("p", { className: "mt-3 text-xs text-muted", children: ["Overdue = issued invoices past their due date. Due = a plan's next bill date has come, or an invoice is unpaid. Open", " ", _jsx("button", { type: "button", className: "text-accent hover:underline", onClick: () => navigate("/invoicing"), children: "Invoicing" }), " ", "or", " ", _jsx("button", { type: "button", className: "text-accent hover:underline", onClick: () => navigate("/receipts"), children: "Receipts" }), " ", "for the details."] })] }));
}
// ── Plans ────────────────────────────────────────────────────────────
function Plans({ onEdit }) {
    const list = usePlans();
    const refresh = useFinRefresh();
    const navigate = useNavigate();
    const projectName = useProjectName();
    const [busy, setBusy] = useState(null);
    const today = todayIso();
    const generate = async (p) => {
        setBusy(p.id);
        try {
            const { invoiceId } = await generateInvoice(p.id);
            toast.success("Draft invoice created — review and send it");
            await refresh();
            navigate(`/invoicing?open=${invoiceId}`);
        }
        catch (err) {
            toast.error(finError(err));
        }
        finally {
            setBusy(null);
        }
    };
    const columns = [
        {
            key: "name",
            header: "Plan",
            sticky: true,
            cell: (p) => (_jsxs("div", { className: "min-w-40", children: [_jsx("p", { className: "truncate font-medium", children: p.name }), _jsxs("p", { className: "truncate text-[11px] text-muted", children: [p.clientName, " \u00B7 ", projectName(p.projectId)] })] })),
        },
        {
            key: "amount",
            header: "Amount",
            className: "text-right",
            cell: (p) => (_jsxs("span", { className: "whitespace-nowrap tabular", children: [inr(p.amount), " ", _jsxs("span", { className: "text-[11px] text-muted", children: ["+", p.gstRate, "%"] })] })),
        },
        { key: "cycle", header: "Cycle", hideSm: true, cell: (p) => _jsx("span", { className: "text-xs", children: CYCLE_LABEL[p.cycle] }) },
        {
            key: "next",
            header: "Next bill",
            cell: (p) => (_jsx("span", { className: `text-xs whitespace-nowrap ${p.status === "active" && p.nextBillDate <= today ? "font-semibold text-amber-600 dark:text-amber-400" : ""}`, children: p.status === "active" ? fmtDate(p.nextBillDate) : "—" })),
        },
        {
            key: "status",
            header: "Status",
            hideSm: true,
            cell: (p) => (_jsx(Badge, { tone: p.status === "active" ? "green" : p.status === "paused" ? "amber" : "neutral", dot: true, children: p.status[0].toUpperCase() + p.status.slice(1) })),
        },
        {
            key: "act",
            header: "",
            className: "text-right",
            cell: (p) => (_jsxs("div", { className: "flex justify-end gap-1", onClick: (e) => e.stopPropagation(), children: [p.status === "active" && (_jsx(Button, { size: "sm", variant: p.nextBillDate <= today ? "primary" : "ghost", loading: busy === p.id, icon: _jsx(FilePlus2, { className: "size-3.5" }), onClick: () => generate(p), children: "Generate invoice" })), _jsx(Button, { size: "icon", variant: "ghost", className: "size-8", title: "Edit plan", onClick: () => onEdit(p), children: _jsx(Pencil, { className: "size-4" }) })] })),
        },
    ];
    if (list.error)
        return _jsx(ErrorState, { error: list.error, onRetry: () => list.refetch() });
    return (_jsx(DataTable, { columns: columns, rows: list.data ?? [], rowKey: (p) => p.id, loading: list.isLoading, onRowClick: onEdit, card: (p) => (_jsxs("div", { className: "space-y-1.5", children: [_jsxs("div", { className: "flex items-center justify-between gap-2", children: [_jsx("span", { className: "truncate font-medium", children: p.name }), _jsx("span", { className: "tabular", children: inr(p.amount) })] }), _jsxs("p", { className: "text-xs text-muted", children: [p.clientName, " \u00B7 ", CYCLE_LABEL[p.cycle], " \u00B7 next ", fmtDate(p.nextBillDate)] })] })), empty: _jsx(EmptyState, { icon: _jsx(CreditCard, { className: "size-5" }), title: "No billing plans yet", description: "Add a plan per project or client (for example monthly maintenance). Each bill date you generate a draft invoice from it." }) }));
}
const CYCLES = Object.keys(CYCLE_LABEL);
function PlanModal({ plan, open, onClose }) {
    const refresh = useFinRefresh();
    const [f, setF] = useState({
        name: "",
        clientId: "",
        projectId: "",
        description: "",
        sac: "998314",
        amount: "",
        gstRate: 18,
        cycle: "monthly",
        startDate: todayIso(),
        nextBillDate: todayIso(),
        dueDays: 15,
        status: "active",
    });
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (!open)
            return;
        setF(plan
            ? { ...plan, amount: String(plan.amount) }
            : { name: "", clientId: "", projectId: "", description: "", sac: "998314", amount: "", gstRate: 18, cycle: "monthly", startDate: todayIso(), nextBillDate: todayIso(), dueDays: 15, status: "active" });
    }, [open, plan]);
    const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
    const save = async () => {
        setBusy(true);
        try {
            await savePlan(plan?.id ?? null, { ...f, amount: Number(f.amount), nextBillDate: plan ? f.nextBillDate : f.startDate });
            toast.success(plan ? "Plan updated" : "Plan added");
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
    return (_jsx(Modal, { open: open, onClose: onClose, size: "lg", title: plan ? "Edit plan" : "New billing plan", description: "A recurring charge. On each bill date use Generate invoice to create the draft.", footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, children: "Cancel" }), _jsx(Button, { variant: "primary", loading: busy, disabled: !f.name.trim() || !f.clientId || !(Number(f.amount) > 0), onClick: save, children: "Save plan" })] }), children: _jsxs("div", { className: "grid gap-4 sm:grid-cols-2", children: [_jsx(Field, { label: "Plan name *", className: "sm:col-span-2", children: _jsx(Input, { value: f.name, placeholder: "e.g. NOAI hosting & maintenance", onChange: (e) => set("name", e.target.value) }) }), _jsx(Field, { label: "Client *", className: "sm:col-span-2", children: _jsx(ClientSelect, { value: f.clientId, projectId: f.projectId, onChange: (c) => setF((x) => ({ ...x, clientId: c?.id ?? "", projectId: x.projectId || c?.projectId || "" })) }) }), _jsx(Field, { label: "Project", children: _jsx(ProjectSelect, { className: "w-full", value: f.projectId, onChange: (v) => set("projectId", v) }) }), _jsx(Field, { label: "Billing cycle *", children: _jsx(Select, { className: "w-full", value: f.cycle, onChange: (e) => set("cycle", e.target.value), children: CYCLES.map((c) => (_jsx("option", { value: c, children: CYCLE_LABEL[c] }, c))) }) }), _jsx(Field, { label: "Amount per cycle (\u20B9, before GST) *", children: _jsx(Input, { type: "number", min: "0", step: "0.01", value: f.amount, onChange: (e) => set("amount", e.target.value) }) }), _jsx(Field, { label: "GST", children: _jsx(Select, { className: "w-full", value: f.gstRate, onChange: (e) => set("gstRate", Number(e.target.value)), children: GST_RATES.map((r) => (_jsxs("option", { value: r, children: [r, "%"] }, r))) }) }), _jsx(Field, { label: "Start date *", children: _jsx(Input, { type: "date", value: f.startDate, onChange: (e) => set("startDate", e.target.value) }) }), plan ? (_jsx(Field, { label: "Next bill date", children: _jsx(Input, { type: "date", value: f.nextBillDate, onChange: (e) => set("nextBillDate", e.target.value) }) })) : (_jsx(Field, { label: "Payment due (days after invoice)", children: _jsx(Input, { type: "number", min: "0", max: "365", value: f.dueDays, onChange: (e) => set("dueDays", Number(e.target.value)) }) })), _jsx(Field, { label: "SAC / HSN", children: _jsx(Input, { value: f.sac, onChange: (e) => set("sac", e.target.value) }) }), plan && (_jsx(Field, { label: "Status", children: _jsxs(Select, { className: "w-full", value: f.status, onChange: (e) => set("status", e.target.value), children: [_jsx("option", { value: "active", children: "Active" }), _jsx("option", { value: "paused", children: "Paused" }), _jsx("option", { value: "cancelled", children: "Cancelled" })] }) })), _jsx(Field, { label: "Line description (on invoice)", className: "sm:col-span-2", children: _jsx(Textarea, { className: "min-h-16", value: f.description, onChange: (e) => set("description", e.target.value) }) })] }) }));
}
// ── Clients ──────────────────────────────────────────────────────────
function Clients({ onEdit }) {
    const list = useClients();
    const projectName = useProjectName();
    const [q, setQ] = useState("");
    const term = q.trim().toLowerCase();
    const rows = (list.data ?? []).filter((c) => !term || [c.name, c.gstin, c.email, c.phone].some((v) => v?.toLowerCase().includes(term)));
    const columns = [
        { key: "name", header: "Client", sticky: true, cell: (c) => _jsx("span", { className: "font-medium", children: c.name }) },
        { key: "project", header: "Project", cell: (c) => _jsx("span", { className: "text-xs", children: projectName(c.projectId) }) },
        { key: "gstin", header: "GSTIN", hideSm: true, cell: (c) => _jsx("span", { className: "font-mono text-xs", children: c.gstin || "—" }) },
        { key: "state", header: "State", hideSm: true, cell: (c) => _jsx("span", { className: "text-xs", children: stateName(c.stateCode) || c.state || "—" }) },
        { key: "email", header: "Email", hideMd: true, cell: (c) => _jsx("span", { className: "text-xs", children: c.email || "—" }) },
        {
            key: "active",
            header: "Status",
            cell: (c) => (_jsx(Badge, { tone: c.active ? "green" : "neutral", dot: true, children: c.active ? "Active" : "Inactive" })),
        },
    ];
    if (list.error)
        return _jsx(ErrorState, { error: list.error, onRetry: () => list.refetch() });
    return (_jsxs(_Fragment, { children: [_jsx("div", { className: "mb-3 w-full sm:w-64", children: _jsx(Input, { value: q, placeholder: "Search name, GSTIN, email", onChange: (e) => setQ(e.target.value) }) }), _jsx(DataTable, { columns: columns, rows: rows, rowKey: (c) => c.id, loading: list.isLoading, onRowClick: onEdit, card: (c) => (_jsxs("div", { children: [_jsx("p", { className: "font-medium", children: c.name }), _jsxs("p", { className: "text-xs text-muted", children: [projectName(c.projectId), c.gstin && ` · ${c.gstin}`] })] })), empty: _jsx(EmptyState, { icon: _jsx(Users, { className: "size-5" }), title: "No clients yet", description: "Add the companies or people you bill." }) })] }));
}
