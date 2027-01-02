import { useEffect, useState } from "react";
import { toast } from "sonner";

import { finError, inr, MODE_LABEL, saveReceipt, todayIso, useAccounts, useFinRefresh, useInvoices, type Client, type Invoice, type PayMode } from "@/api/fin";
import { Modal } from "@/components/ui/overlay";
import { Button, Input, Select, Textarea } from "@/components/ui/primitives";

import { ClientSelect, Field, ProjectSelect } from "./shared";

/**
 * Payment nond. Invoice dila (invoice drawer madhun) tar to fixed; nahitar client nivadun tyache
 * unpaid invoices kinva "advance / without invoice". Account nivadla tar Accounts madhe income.
 */
export function ReceiptModal({ open, onClose, invoice, onSaved }: { open: boolean; onClose: () => void; invoice?: Invoice; onSaved?: (number: string) => void }) {
  const refresh = useFinRefresh();
  const { data: accounts } = useAccounts();
  const { data: invoices } = useInvoices();
  const [client, setClient] = useState<Client | null>(null);
  const [invoiceId, setInvoiceId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIso());
  const [mode, setMode] = useState<PayMode>("upi");
  const [reference, setReference] = useState("");
  const [accountId, setAccountId] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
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
    if (open && activeAccounts.length === 1) setAccountId(activeAccounts[0].id);
  }, [open, activeAccounts.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const clientId = invoice?.clientId ?? client?.id ?? "";
  // DEV-000267: an issued proforma takes payments too (quotations never).
  const openInvoices = (invoices ?? []).filter((i) => i.clientId === clientId && i.kind !== "quotation" && (i.status === "issued" || i.status === "partial"));
  const target = invoice ?? openInvoices.find((i) => i.id === invoiceId);
  const over = !!target && Number(amount) > target.balance;
  const onProforma = target?.kind === "proforma";

  const save = async () => {
    setBusy(true);
    try {
      const r = await saveReceipt({ invoiceId: target?.id ?? null, clientId, projectId, amount: Number(amount), date, mode, reference, accountId: accountId || null, notes });
      toast.success(r.invoiceNumber ? `Receipt ${r.number} recorded and invoice ${r.invoiceNumber} made for ${inr(Number(amount))}` : `Receipt ${r.number} recorded`);
      await refresh();
      onSaved?.(r.number);
      onClose();
    } catch (err) {
      toast.error(finError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={invoice ? `Record payment · ${invoice.number}` : "New receipt"}
      description={
        invoice
          ? `Balance ${inr(invoice.balance)} of ${inr(invoice.total)}${onProforma ? ". An invoice is made for the amount you enter." : ""}`
          : "Record a payment against an invoice or proforma, or an advance without one."
      }
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!clientId || !(Number(amount) > 0) || over} onClick={save}>
            Save receipt
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {!invoice && (
          <>
            <Field label="Client *" className="sm:col-span-2">
              <ClientSelect
                value={client?.id ?? ""}
                onChange={(c) => {
                  setClient(c);
                  setInvoiceId("");
                  setProjectId(c?.projectId ?? "");
                }}
              />
            </Field>
            <Field label="Against invoice / proforma" hint={clientId && !openInvoices.length ? "nothing unpaid" : onProforma ? "an invoice is made for this amount" : undefined}>
              <Select
                className="w-full"
                value={invoiceId}
                disabled={!clientId}
                onChange={(e) => {
                  setInvoiceId(e.target.value);
                  const i = openInvoices.find((x) => x.id === e.target.value);
                  if (i) {
                    setAmount(String(i.balance));
                    setProjectId(i.projectId);
                  }
                }}
              >
                <option value="">No invoice (advance / other)</option>
                {openInvoices.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.kind === "proforma" ? "Proforma " : ""}
                    {i.number} · balance {inr(i.balance)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Project">
              <ProjectSelect className="w-full" value={projectId} onChange={setProjectId} />
            </Field>
          </>
        )}
        <Field label="Amount (₹) *" hint={over ? <span className="text-rose-600">more than balance</span> : undefined}>
          <Input type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus={!!invoice} />
        </Field>
        <Field label="Payment date *">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Mode *">
          <Select className="w-full" value={mode} onChange={(e) => setMode(e.target.value as PayMode)}>
            {Object.entries(MODE_LABEL).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Reference" hint="UTR / cheque no.">
          <Input value={reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
        <Field label="Deposited to account" hint="adds income in Accounts" className="sm:col-span-2">
          <Select className="w-full" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">{activeAccounts.length ? "Don't post to Accounts" : "No accounts yet — add one in Accounts"}</option>
            {activeAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Notes" className="sm:col-span-2">
          <Textarea className="min-h-16" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
