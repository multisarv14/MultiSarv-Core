import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { finError, inr, MODE_LABEL, saveReceipt, todayIso, useAccounts, useFinRefresh, useInvoices } from "@/api/fin";
import { Modal } from "@/components/ui/overlay";
import { Button, Input, Select, Textarea } from "@/components/ui/primitives";
import { ClientSelect, Field, ProjectSelect } from "./shared";
/**
 * Payment nond. Invoice dila (invoice drawer madhun) tar to fixed; nahitar client nivadun tyache
 * unpaid invoices kinva "advance / without invoice". Account nivadla tar Accounts madhe income.
 */
export function ReceiptModal({ open, onClose, invoice, onSaved }) {
    const refresh = useFinRefresh();
    const { data: accounts } = useAccounts();
    const { data: invoices } = useInvoices();
    const [client, setClient] = useState(null);
    const [invoiceId, setInvoiceId] = useState("");
    const [projectId, setProjectId] = useState("");
    const [amount, setAmount] = useState("");
    const [date, setDate] = useState(todayIso());
    const [mode, setMode] = useState("upi");
    const [reference, setReference] = useState("");
    const [accountId, setAccountId] = useState("");
    const [notes, setNotes] = useState("");
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (!open)
            return;
        setClient(null);
        setInvoiceId(invoice?.id ?? "");
        setProjectId(invoice?.projectId ?? "");
        setAmount(invoice ? String(invoice.balance) : "");
        setDate(todayIso());
        setMode("upi");
        setReference("");
        setNotes("");
    }, [open, invoice]);
    // Ekach account asel tar to aapoaap.
    const activeAccounts = (accounts ?? []).filter((a) => a.active);
    useEffect(() => {
        if (open && activeAccounts.length === 1)
            setAccountId(activeAccounts[0].id);
    }, [open, activeAccounts.length]); // eslint-disable-line react-hooks/exhaustive-deps
    const clientId = invoice?.clientId ?? client?.id ?? "";
    const openInvoices = (invoices ?? []).filter((i) => i.clientId === clientId && (i.status === "issued" || i.status === "partial"));
    const target = invoice ?? openInvoices.find((i) => i.id === invoiceId);
    const over = !!target && Number(amount) > target.balance;
    const save = async () => {
        setBusy(true);
        try {
            const r = await saveReceipt({ invoiceId: target?.id ?? null, clientId, projectId, amount: Number(amount), date, mode, reference, accountId: accountId || null, notes });
            toast.success(`Receipt ${r.number} recorded`);
            await refresh();
            onSaved?.(r.number);
            onClose();
        }
        catch (err) {
            toast.error(finError(err));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsx(Modal, { open: open, onClose: onClose, size: "lg", title: invoice ? `Record payment · ${invoice.number}` : "New receipt", description: invoice ? `Balance ${inr(invoice.balance)} of ${inr(invoice.total)}` : "Record a payment against an invoice, or an advance without one.", footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, children: "Cancel" }), _jsx(Button, { variant: "primary", loading: busy, disabled: !clientId || !(Number(amount) > 0) || over, onClick: save, children: "Save receipt" })] }), children: _jsxs("div", { className: "grid gap-4 sm:grid-cols-2", children: [!invoice && (_jsxs(_Fragment, { children: [_jsx(Field, { label: "Client *", className: "sm:col-span-2", children: _jsx(ClientSelect, { value: client?.id ?? "", onChange: (c) => {
                                    setClient(c);
                                    setInvoiceId("");
                                    setProjectId(c?.projectId ?? "");
                                } }) }), _jsx(Field, { label: "Against invoice", hint: clientId && !openInvoices.length ? "no unpaid invoices" : undefined, children: _jsxs(Select, { className: "w-full", value: invoiceId, disabled: !clientId, onChange: (e) => {
                                    setInvoiceId(e.target.value);
                                    const i = openInvoices.find((x) => x.id === e.target.value);
                                    if (i) {
                                        setAmount(String(i.balance));
                                        setProjectId(i.projectId);
                                    }
                                }, children: [_jsx("option", { value: "", children: "No invoice (advance / other)" }), openInvoices.map((i) => (_jsxs("option", { value: i.id, children: [i.number, " \u00B7 balance ", inr(i.balance)] }, i.id)))] }) }), _jsx(Field, { label: "Project", children: _jsx(ProjectSelect, { className: "w-full", value: projectId, onChange: setProjectId }) })] })), _jsx(Field, { label: "Amount (\u20B9) *", hint: over ? _jsx("span", { className: "text-rose-600", children: "more than balance" }) : undefined, children: _jsx(Input, { type: "number", min: "0", step: "0.01", value: amount, onChange: (e) => setAmount(e.target.value), autoFocus: !!invoice }) }), _jsx(Field, { label: "Payment date *", children: _jsx(Input, { type: "date", value: date, onChange: (e) => setDate(e.target.value) }) }), _jsx(Field, { label: "Mode *", children: _jsx(Select, { className: "w-full", value: mode, onChange: (e) => setMode(e.target.value), children: Object.entries(MODE_LABEL).map(([v, l]) => (_jsx("option", { value: v, children: l }, v))) }) }), _jsx(Field, { label: "Reference", hint: "UTR / cheque no.", children: _jsx(Input, { value: reference, onChange: (e) => setReference(e.target.value) }) }), _jsx(Field, { label: "Deposited to account", hint: "adds income in Accounts", className: "sm:col-span-2", children: _jsxs(Select, { className: "w-full", value: accountId, onChange: (e) => setAccountId(e.target.value), children: [_jsx("option", { value: "", children: activeAccounts.length ? "Don't post to Accounts" : "No accounts yet — add one in Accounts" }), activeAccounts.map((a) => (_jsx("option", { value: a.id, children: a.name }, a.id)))] }) }), _jsx(Field, { label: "Notes", className: "sm:col-span-2", children: _jsx(Textarea, { className: "min-h-16", value: notes, onChange: (e) => setNotes(e.target.value) }) })] }) }));
}
