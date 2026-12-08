import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { finError, saveClient, STATES, useClients, useFinRefresh, invoiceState } from "@/api/fin";
import { Modal } from "@/components/ui/overlay";
import { Badge, Button, Input, Label, Select, Textarea, Toggle } from "@/components/ui/primitives";
import { useProjects } from "@/context/projects";
/** Form cha ek field: label + control (+ chhota hint). */
export function Field({ label, hint, children, className }) {
    return (_jsxs("label", { className: `block ${className ?? ""}`, children: [_jsx(Label, { hint: hint, children: label }), children] }));
}
export function InvoiceBadge({ invoice }) {
    const s = invoiceState(invoice);
    return (_jsx(Badge, { tone: s.tone, dot: true, children: s.label }));
}
/** Project naav (core projects list madhun); nasel tar "General". */
export function useProjectName() {
    const projects = useProjects();
    return (id) => (id ? (projects.find((p) => p.id === id)?.name ?? id) : "General");
}
export function ProjectSelect({ value, onChange, className, allLabel }) {
    const projects = useProjects();
    return (_jsxs(Select, { className: className, value: value, onChange: (e) => onChange(e.target.value), "aria-label": "Project", children: [_jsx("option", { value: "", children: allLabel ?? "General (no project)" }), projects.map((p) => (_jsx("option", { value: p.id, children: p.name }, p.id)))] }));
}
/** Client dropdown + "New client" (lagech banavto ani nivadto). */
export function ClientSelect({ value, onChange, projectId }) {
    const { data: clients } = useClients();
    const [adding, setAdding] = useState(false);
    const list = (clients ?? []).filter((c) => c.active || c.id === value);
    return (_jsxs("div", { className: "flex gap-2", children: [_jsxs(Select, { className: "min-w-0 flex-1", value: value, onChange: (e) => onChange(list.find((c) => c.id === e.target.value) ?? null), "aria-label": "Client", children: [_jsx("option", { value: "", children: clients ? "Select client…" : "Loading…" }), list.map((c) => (_jsxs("option", { value: c.id, children: [c.name, c.gstin ? ` · ${c.gstin}` : ""] }, c.id)))] }), _jsx(Button, { type: "button", icon: _jsx(Plus, { className: "size-4" }), onClick: () => setAdding(true), children: "New" }), _jsx(ClientModal, { open: adding, client: null, defaultProject: projectId, onClose: () => setAdding(false), onSaved: (c) => onChange(c) })] }));
}
const EMPTY = { name: "", projectId: "", gstin: "", stateCode: "", state: "", address: "", email: "", phone: "", contact: "", active: true };
export function ClientModal({ open, client, defaultProject, onClose, onSaved, }) {
    const refresh = useFinRefresh();
    const [f, setF] = useState(EMPTY);
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (open)
            setF(client ? { ...EMPTY, ...client } : { ...EMPTY, projectId: defaultProject ?? "" });
    }, [open, client, defaultProject]);
    const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
    // GSTIN dila ki state code tyatunach.
    const gstState = /^\d{2}/.test(f.gstin) ? f.gstin.slice(0, 2) : "";
    const save = async () => {
        setBusy(true);
        try {
            const data = { ...f, gstin: f.gstin.trim().toUpperCase(), stateCode: gstState || f.stateCode };
            const { id } = await saveClient(client?.id ?? null, data);
            toast.success(client ? "Client updated" : "Client added");
            await refresh();
            onSaved?.({ ...data, id });
            onClose();
        }
        catch (err) {
            toast.error(finError(err));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsx(Modal, { open: open, onClose: onClose, size: "lg", title: client ? "Edit client" : "New client", description: "The billing party on invoices and receipts. GSTIN decides CGST + SGST or IGST.", footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, children: "Cancel" }), _jsx(Button, { variant: "primary", loading: busy, disabled: !f.name.trim(), onClick: save, children: "Save client" })] }), children: _jsxs("div", { className: "grid gap-4 sm:grid-cols-2", children: [_jsx(Field, { label: "Client / company name *", className: "sm:col-span-2", children: _jsx(Input, { value: f.name, onChange: (e) => set("name", e.target.value), autoFocus: true }) }), _jsx(Field, { label: "Project", children: _jsx(ProjectSelect, { className: "w-full", value: f.projectId, onChange: (v) => set("projectId", v) }) }), _jsx(Field, { label: "GSTIN", hint: "optional", children: _jsx(Input, { value: f.gstin, maxLength: 15, placeholder: "27ABCDE1234F1Z5", onChange: (e) => set("gstin", e.target.value.toUpperCase()) }) }), _jsx(Field, { label: "State (place of supply)", hint: gstState ? "from GSTIN" : undefined, children: _jsxs(Select, { className: "w-full", value: gstState || f.stateCode, disabled: !!gstState, onChange: (e) => set("stateCode", e.target.value), children: [_jsx("option", { value: "", children: "Not known" }), STATES.map(([c, n]) => (_jsxs("option", { value: c, children: [c, " \u00B7 ", n] }, c)))] }) }), _jsx(Field, { label: "Contact person", children: _jsx(Input, { value: f.contact, onChange: (e) => set("contact", e.target.value) }) }), _jsx(Field, { label: "Email", hint: "invoices are sent here", children: _jsx(Input, { type: "email", value: f.email, onChange: (e) => set("email", e.target.value) }) }), _jsx(Field, { label: "Phone", children: _jsx(Input, { value: f.phone, onChange: (e) => set("phone", e.target.value) }) }), _jsx(Field, { label: "Billing address", className: "sm:col-span-2", children: _jsx(Textarea, { className: "min-h-20", value: f.address, onChange: (e) => set("address", e.target.value) }) }), client && (_jsxs("label", { className: "flex items-center gap-2 text-sm sm:col-span-2", children: [_jsx(Toggle, { size: "sm", checked: f.active, onChange: (v) => set("active", v) }), " Active (shown in client lists)"] }))] }) }));
}
/** Chhota saransh card (label + motha akda). */
export function Figure({ label, value, tone }) {
    const color = tone === "green" ? "text-emerald-600 dark:text-emerald-400" : tone === "red" ? "text-rose-600 dark:text-rose-400" : tone === "amber" ? "text-amber-600 dark:text-amber-400" : "";
    return (_jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "truncate text-[11px] font-medium tracking-wide text-muted uppercase", children: label }), _jsx("p", { className: `mt-0.5 truncate text-lg font-semibold tabular ${color}`, children: value })] }));
}
