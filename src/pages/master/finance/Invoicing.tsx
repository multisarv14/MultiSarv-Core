import { useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeft, Ban, CheckCircle2, Download, FileText, IndianRupee, Mail, Pencil, Plus, Printer, Send, Trash2, X, XCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import {
  addDaysIso,
  finError,
  fmtDate,
  GST_RATES,
  inr,
  invoiceAction,
  invoiceState,
  KIND,
  previewTotals,
  saveInvoice,
  stateName,
  todayIso,
  useClients,
  useCompanyState,
  useFinRefresh,
  useInvoice,
  useInvoices,
  useServices,
  SERVICE_UNIT,
  type Client,
  type DocKind,
  type Invoice,
  type InvoiceActionName,
  type InvoiceLine,
} from "@/api/fin";
import { FilterMenu } from "@/components/ui/FilterMenu";
import { DataTable, ErrorState, PageHeader, StatCard, type Column } from "@/components/ui/data";
import { ConfirmDialog, Drawer, Modal } from "@/components/ui/overlay";
import { Button, Card, EmptyState, Input, KV, Segmented, Select, Skeleton, Textarea } from "@/components/ui/primitives";
import { downloadCsv } from "@/lib/utils";

import { ReceiptModal } from "./ReceiptModal";
import { ClientSelect, Field, InvoiceBadge, ProjectLabel, ProjectSelect, useProjectName } from "./shared";

type Filter = "all" | "draft" | "unpaid" | "partial" | "overdue" | "paid" | "cancelled" | "sent" | "expired" | "accepted" | "declined";

/** DEV-000267: each kind has its own list filter. */
const FILTERS: Record<DocKind, [Filter, string][]> = {
  invoice: [["all", "All"], ["draft", "Drafts"], ["unpaid", "Unpaid"], ["overdue", "Overdue"], ["paid", "Paid"], ["cancelled", "Cancelled"]],
  proforma: [["all", "All"], ["draft", "Drafts"], ["unpaid", "Awaiting payment"], ["partial", "Part paid"], ["paid", "Fully paid"], ["cancelled", "Cancelled"]],
  quotation: [["all", "All"], ["draft", "Drafts"], ["sent", "Sent"], ["expired", "Expired"], ["accepted", "Accepted"], ["declined", "Declined"], ["cancelled", "Cancelled"]],
};
const KINDS: DocKind[] = ["quotation", "proforma", "invoice"];
const kindOf = (i: Pick<Invoice, "kind">): DocKind => i.kind ?? "invoice";

const pass = (i: Invoice, f: Filter) =>
  f === "all" ||
  (f === "draft" && i.status === "draft") ||
  (f === "unpaid" && (kindOf(i) === "proforma" ? i.status === "issued" : i.status === "issued" || i.status === "partial")) ||
  (f === "partial" && i.status === "partial") ||
  (f === "overdue" && i.overdue) ||
  (f === "paid" && i.status === "paid") ||
  (f === "cancelled" && i.status === "cancelled") ||
  (f === "sent" && i.status === "issued" && !i.overdue) ||
  (f === "expired" && i.status === "issued" && i.overdue) ||
  (f === "accepted" && i.status === "accepted") ||
  (f === "declined" && i.status === "declined");

export const printUrl = (id: string) => `${import.meta.env.BASE_URL}invoicing/${id}/print`;

export function Invoicing() {
  const [params, setParams] = useSearchParams();
  const list = useInvoices();
  const projectName = useProjectName();
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [project, setProject] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [editing, setEditing] = useState<Invoice | "new" | null>(null);
  const kind: DocKind = (["quotation", "proforma"] as const).find((k) => k === params.get("kind")) ?? "invoice";
  const K = KIND[kind];
  const setKind = (k: DocKind) => {
    setFilter("all");
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (k === "invoice") n.delete("kind");
        else n.set("kind", k);
        n.delete("open");
        return n;
      },
      { replace: true },
    );
  };
  const openId = params.get("open");
  const setOpen = (id: string | null) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (id) n.set("open", id);
        else n.delete("open");
        return n;
      },
      { replace: !id },
    );

  const every = list.data ?? [];
  const all = every.filter((i) => kindOf(i) === kind);
  const term = q.trim().toLowerCase();
  const rows = all.filter(
    (i) =>
      pass(i, filter) &&
      (!project || i.projectId === project) &&
      (!from || i.date >= from) &&
      (!to || i.date <= to) &&
      (!term || [i.number, i.client.name, i.client.gstin, ...i.lines.map((l) => l.description)].some((v) => v?.toLowerCase().includes(term))),
  );

  const stats = useMemo(() => {
    const live = all.filter((i) => i.status !== "draft" && i.status !== "cancelled");
    const month = todayIso().slice(0, 7);
    const open = live.filter((i) => i.status === "issued" || i.status === "partial");
    return {
      outstanding: live.reduce((s, i) => s + i.balance, 0),
      overdue: live.filter((i) => i.overdue).reduce((s, i) => s + i.balance, 0),
      overdueCount: live.filter((i) => i.overdue).length,
      month: live.filter((i) => i.date.startsWith(month)).reduce((s, i) => s + i.total, 0),
      drafts: all.filter((i) => i.status === "draft").length,
      // Proforma
      awaiting: open.reduce((s, i) => s + i.balance, 0),
      awaitingCount: open.length,
      received: live.reduce((s, i) => s + i.paid, 0),
      // Quotation
      sent: live.filter((i) => i.status === "issued" && !i.overdue).reduce((s, i) => s + i.total, 0),
      sentCount: live.filter((i) => i.status === "issued" && !i.overdue).length,
      accepted: live.filter((i) => i.status === "accepted").reduce((s, i) => s + i.total, 0),
      acceptedCount: live.filter((i) => i.status === "accepted").length,
      expiredCount: live.filter((i) => i.status === "issued" && i.overdue).length,
    };
  }, [all]);

  const columns: Column<Invoice>[] = [
    {
      key: "number",
      header: K.one,
      sticky: true,
      cell: (i) => <span className="font-mono text-xs font-semibold whitespace-nowrap">{i.number ?? "Draft"}</span>,
    },
    {
      key: "client",
      header: "Client",
      cell: (i) => (
        <div className="min-w-40">
          <p className="truncate font-medium">{i.client.name}</p>
          <p className="truncate text-[11px] text-muted"><ProjectLabel id={i.projectId} /></p>
        </div>
      ),
    },
    { key: "date", header: "Date", cell: (i) => <span className="text-xs whitespace-nowrap">{fmtDate(i.date)}</span> },
    { key: "due", header: K.due.replace(" date", ""), hideSm: true, cell: (i) => <span className="text-xs whitespace-nowrap text-muted">{fmtDate(i.dueDate)}</span> },
    { key: "total", header: "Total", className: "text-right", cell: (i) => <span className="font-medium whitespace-nowrap tabular">{inr(i.total)}</span> },
    {
      key: "balance",
      header: "Balance",
      hideSm: true,
      className: "text-right",
      cell: (i) => <span className="whitespace-nowrap text-muted tabular">{kind === "quotation" || i.status === "draft" || i.status === "cancelled" ? "—" : inr(i.balance)}</span>,
    },
    { key: "status", header: "Status", cell: (i) => <InvoiceBadge invoice={i} /> },
  ];

  return (
    <>
      <PageHeader
        title="Invoicing"
        description="Quotations, proforma invoices and invoices for every project and client. A payment on a proforma makes an invoice for that amount."
        actions={
          <>
            <Button
              icon={<Download className="size-4" />}
              disabled={rows.length === 0}
              onClick={() =>
                downloadCsv(
                  `${K.many.toLowerCase()}.csv`,
                  rows.map((i) => ({
                    type: K.one,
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
                  })),
                )
              }
            >
              CSV
            </Button>
            <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setEditing("new")}>
              New {K.one.toLowerCase()}
            </Button>
          </>
        }
      />

      <div className="mb-4">
        <Segmented
          value={kind}
          onChange={setKind}
          options={KINDS.map((k) => ({ value: k, label: KIND[k].many, count: every.filter((i) => kindOf(i) === k).length }))}
        />
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kind === "invoice" && (
          <>
            <StatCard index={0} label="Outstanding" value={inr(stats.outstanding)} icon={<IndianRupee className="size-4" />} loading={list.isLoading} onClick={() => setFilter("unpaid")} />
            <StatCard index={1} tone="red" label="Overdue" value={inr(stats.overdue)} hint={`${stats.overdueCount} invoices`} icon={<Ban className="size-4" />} loading={list.isLoading} onClick={() => setFilter("overdue")} />
            <StatCard index={2} tone="green" label="Invoiced this month" value={inr(stats.month)} icon={<FileText className="size-4" />} loading={list.isLoading} />
          </>
        )}
        {kind === "proforma" && (
          <>
            <StatCard index={0} label="Awaiting payment" value={inr(stats.awaiting)} hint={`${stats.awaitingCount} proforma · not revenue`} icon={<IndianRupee className="size-4" />} loading={list.isLoading} onClick={() => setFilter("unpaid")} />
            <StatCard index={1} tone="green" label="Received" value={inr(stats.received)} hint="invoiced as it came in" icon={<CheckCircle2 className="size-4" />} loading={list.isLoading} onClick={() => setFilter("paid")} />
            <StatCard index={2} tone="blue" label="Proforma this month" value={inr(stats.month)} icon={<FileText className="size-4" />} loading={list.isLoading} />
          </>
        )}
        {kind === "quotation" && (
          <>
            <StatCard index={0} tone="blue" label="Sent, waiting" value={inr(stats.sent)} hint={`${stats.sentCount} quotations`} icon={<Send className="size-4" />} loading={list.isLoading} onClick={() => setFilter("sent")} />
            <StatCard index={1} tone="green" label="Accepted" value={inr(stats.accepted)} hint={`${stats.acceptedCount} quotations`} icon={<CheckCircle2 className="size-4" />} loading={list.isLoading} onClick={() => setFilter("accepted")} />
            <StatCard index={2} tone="red" label="Expired" value={String(stats.expiredCount)} hint="past valid until" icon={<XCircle className="size-4" />} loading={list.isLoading} onClick={() => setFilter("expired")} />
          </>
        )}
        <StatCard index={3} tone="amber" label="Drafts" value={String(stats.drafts)} icon={<Pencil className="size-4" />} loading={list.isLoading} onClick={() => setFilter("draft")} />
      </div>

      {/* Ekach oli: status tabs, search ani Filters (project, date). */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented
          value={filter}
          onChange={setFilter}
          options={FILTERS[kind].map(([f, label]) => ({
            value: f,
            label,
            count: all.filter((i) => pass(i, f)).length,
          }))}
        />
        <div className="ml-auto flex w-full items-center gap-2 sm:w-auto">
          <div className="min-w-0 flex-1 sm:w-60 sm:flex-none">
            <Input value={q} placeholder="Search number, client, GSTIN, item" onChange={(e) => setQ(e.target.value)} />
          </div>
          <FilterMenu
            active={(project ? 1 : 0) + (from || to ? 1 : 0)}
            onReset={() => {
              setProject("");
              setFrom("");
              setTo("");
            }}
          >
            <ProjectSelect className="w-full" value={project} onChange={setProject} allLabel="All projects" />
            <div className="flex items-center gap-1.5">
              <Input type="date" className="min-w-0 flex-1" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
              <span className="text-xs text-muted">–</span>
              <Input type="date" className="min-w-0 flex-1" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
            </div>
          </FilterMenu>
        </div>
      </div>

      {list.error ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(i) => i.id}
          loading={list.isLoading}
          onRowClick={(i) => setOpen(i.id)}
          card={(i) => (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold">{i.number ?? "Draft"}</span>
                <InvoiceBadge invoice={i} />
              </div>
              <p className="truncate text-sm font-medium">{i.client.name}</p>
              <div className="flex items-center justify-between text-xs text-muted">
                <span>
                  {fmtDate(i.date)} · {K.due.replace(" date", "").toLowerCase()} {fmtDate(i.dueDate)}
                </span>
                <span className="font-semibold text-text tabular">{inr(i.total)}</span>
              </div>
            </div>
          )}
          empty={
            <EmptyState
              icon={<FileText className="size-5" />}
              title={all.length ? `No ${K.many.toLowerCase()} match these filters` : `No ${K.many.toLowerCase()} yet`}
              description={
                all.length
                  ? undefined
                  : kind === "quotation"
                    ? "Send a price to a client. When they agree, one button turns it into a proforma."
                    : kind === "proforma"
                      ? "Ask for payment with a proforma. Each payment you record makes an invoice for that amount."
                      : "Create the first invoice, or set up a billing plan to generate them."
              }
              action={
                !all.length && (
                  <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setEditing("new")}>
                    New {K.one.toLowerCase()}
                  </Button>
                )
              }
            />
          }
        />
      )}

      <InvoiceEditor kind={editing && editing !== "new" ? kindOf(editing) : kind} invoice={editing === "new" ? null : editing} open={!!editing} onClose={() => setEditing(null)} onSaved={(id) => setOpen(id)} />
      <InvoiceDrawer id={openId} onClose={() => setOpen(null)} onEdit={(i) => setEditing(i)} onOpen={(id) => setOpen(id)} />
    </>
  );
}

// ── Editor ───────────────────────────────────────────────────────────

/** No company GSTIN (not registered for GST) → new lines start at 0% GST. */
const blankLine = (gst: boolean): InvoiceLine => ({ description: "", sac: "998314", qty: 1, rate: 0, gstRate: gst ? 18 : 0 });

export function InvoiceEditor({
  kind = "invoice",
  invoice,
  open,
  onClose,
  onSaved,
}: {
  kind?: DocKind;
  invoice: Invoice | null;
  open: boolean;
  onClose: () => void;
  onSaved?: (id: string) => void;
}) {
  const refresh = useFinRefresh();
  const { data: clients } = useClients();
  const sellerState = useCompanyState();
  const K = KIND[kind];
  const [clientId, setClientId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [date, setDate] = useState(todayIso());
  const [dueDate, setDueDate] = useState(addDaysIso(todayIso(), 15));
  const [lines, setLines] = useState<InvoiceLine[]>([blankLine(!!sellerState)]);
  const [notes, setNotes] = useState("");
  const [terms, setTerms] = useState("Payment due by the due date. Please quote the invoice number with your payment.");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setClientId(invoice?.clientId ?? "");
    setProjectId(invoice?.projectId ?? "");
    setDate(invoice?.date ?? todayIso());
    setDueDate(invoice?.dueDate ?? addDaysIso(todayIso(), 15));
    setLines(invoice?.lines.map((l) => ({ description: l.description, sac: l.sac, qty: l.qty, rate: l.rate, gstRate: l.gstRate })) ?? [blankLine(!!sellerState)]);
    setNotes(invoice?.notes ?? "");
    if (invoice) setTerms(invoice.terms);
    else
      setTerms(
        kind === "quotation"
          ? "Prices are valid until the date above. Work starts after the proforma is paid."
          : kind === "proforma"
            ? "Please pay by the date above. An invoice is issued for each payment received."
            : "Payment due by the due date. Please quote the invoice number with your payment.",
      );
  }, [open, invoice, kind, sellerState]);

  const client = clients?.find((c) => c.id === clientId) ?? null;
  const interState = !!sellerState && !!client?.stateCode && client.stateCode !== sellerState;
  const totals = previewTotals(lines, interState);
  const setLine = (i: number, patch: Partial<InvoiceLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  // DEV-000269: pick a service from Finance → Services; fills a blank last row, otherwise adds a row. All stays editable.
  const services = useServices();
  const activeServices = (services.data ?? []).filter((s) => s.active);
  const addService = (id: string) => {
    const s = activeServices.find((x) => x.id === id);
    if (!s) return;
    const line: InvoiceLine = { ...blankLine(!!sellerState), description: s.name, sac: s.sac, rate: s.rate };
    setLines((ls) => {
      const last = ls[ls.length - 1];
      return last && !last.description.trim() && !last.rate ? [...ls.slice(0, -1), line] : [...ls, line];
    });
  };
  const pickClient = (c: Client | null) => {
    setClientId(c?.id ?? "");
    if (c?.projectId && !projectId) setProjectId(c.projectId);
  };

  const save = async () => {
    setBusy(true);
    try {
      const { id } = await saveInvoice(invoice?.id ?? null, { kind, clientId, projectId, date, dueDate, lines, notes, terms });
      toast.success(invoice ? "Draft updated" : `Draft ${K.one.toLowerCase()} created — review it, then Issue or Send`);
      await refresh();
      onClose();
      onSaved?.(id);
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
      size="xl"
      title={invoice ? `Edit draft ${K.one.toLowerCase()}` : `New ${K.one.toLowerCase()}`}
      description={`Saved as a draft. The ${K.series} number is given when you issue or send it.`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!clientId || lines.some((l) => !l.description.trim())} onClick={save}>
            Save draft
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Client *" className="sm:col-span-2">
            <ClientSelect value={clientId} onChange={pickClient} projectId={projectId} />
          </Field>
          <Field label="Project">
            <ProjectSelect className="w-full" value={projectId} onChange={setProjectId} />
          </Field>
          <Field label="Place of supply" hint={client ? (interState ? "IGST" : "CGST + SGST") : undefined}>
            <Input readOnly value={client ? stateName(client.stateCode) || "Same state (not set)" : "—"} />
          </Field>
          <Field label={`${K.one} date *`}>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label={`${K.due} *`}>
            <Input type="date" value={dueDate} min={date} onChange={(e) => setDueDate(e.target.value)} />
          </Field>
        </div>
        {!sellerState && (
          <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
            Your company has no GSTIN in Founder Hub → Company Profile, so new items start at 0% GST and the print says “Invoice”, not “Tax Invoice”. Once you register for GST, add the GSTIN there.
          </p>
        )}

        <div>
          <p className="mb-2 text-sm font-semibold">Items</p>
          <div className="space-y-3">
            {lines.map((l, i) => (
              <div key={i} className="grid grid-cols-2 gap-2 rounded-xl border border-border p-3 sm:grid-cols-[minmax(0,1fr)_6rem_5rem_7rem_6rem_auto] sm:items-end sm:border-0 sm:p-0">
                <Field label={i === 0 ? "Description *" : ""} className="col-span-2 sm:col-span-1">
                  <Input value={l.description} placeholder="e.g. App maintenance – December" onChange={(e) => setLine(i, { description: e.target.value })} />
                </Field>
                <Field label={i === 0 ? "SAC / HSN" : ""}>
                  <Input value={l.sac} onChange={(e) => setLine(i, { sac: e.target.value })} />
                </Field>
                <Field label={i === 0 ? "Qty" : ""}>
                  <Input type="number" min="0" step="any" value={l.qty} onChange={(e) => setLine(i, { qty: Number(e.target.value) })} />
                </Field>
                <Field label={i === 0 ? "Rate (₹)" : ""}>
                  <Input type="number" min="0" step="0.01" value={l.rate} onChange={(e) => setLine(i, { rate: Number(e.target.value) })} />
                </Field>
                <Field label={i === 0 ? "GST" : ""}>
                  <Select className="w-full" value={l.gstRate} onChange={(e) => setLine(i, { gstRate: Number(e.target.value) })}>
                    {GST_RATES.map((r) => (
                      <option key={r} value={r}>
                        {r}%
                      </option>
                    ))}
                  </Select>
                </Field>
                <Button
                  variant="ghost"
                  size="icon"
                  className="justify-self-end"
                  disabled={lines.length === 1}
                  aria-label="Remove item"
                  onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}
                >
                  <X className="size-4" />
                </Button>
              </div>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button size="sm" variant="ghost" icon={<Plus className="size-3.5" />} onClick={() => setLines((ls) => [...ls, blankLine(!!sellerState)])}>
              Add item
            </Button>
            {activeServices.length > 0 && (
              <Select className="h-8 w-auto max-w-full text-xs" value="" aria-label="Add from services" onChange={(e) => addService(e.target.value)}>
                <option value="">Add from services…</option>
                {[...new Set(activeServices.map((s) => s.group))].map((g) => (
                  <optgroup key={g} label={g}>
                    {activeServices
                      .filter((s) => s.group === g)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} · {SERVICE_UNIT[s.unit]}
                          {s.rate ? ` · ${inr(s.rate)}` : ""}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </Select>
            )}
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="grid gap-4">
            <Field label={`Notes (shown on ${K.one.toLowerCase()})`}>
              <Textarea className="min-h-16" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            <Field label="Terms">
              <Textarea className="min-h-16" value={terms} onChange={(e) => setTerms(e.target.value)} />
            </Field>
          </div>
          <Totals t={{ ...totals, interState }} />
        </div>
      </div>
    </Modal>
  );
}

function Totals({ t }: { t: { subtotal: number; cgst: number; sgst: number; igst: number; tax?: number; roundOff: number; total: number; interState: boolean } }) {
  const noTax = (t.tax ?? t.cgst + t.sgst + t.igst) === 0;
  const row = (label: string, v: number, strong = false) => (
    <div className={`flex justify-between py-1 ${strong ? "border-t border-border pt-2 text-base font-semibold" : "text-sm"}`}>
      <span className={strong ? "" : "text-muted"}>{label}</span>
      <span className="tabular">{inr(v)}</span>
    </div>
  );
  return (
    <Card className="self-start p-4">
      {row(noTax ? "Amount" : "Taxable value", t.subtotal)}
      {noTax ? null : t.interState ? row("IGST", t.igst) : (
        <>
          {row("CGST", t.cgst)}
          {row("SGST", t.sgst)}
        </>
      )}
      {row("Round off", t.roundOff)}
      {row("Total", t.total, true)}
    </Card>
  );
}

// ── Drawer ───────────────────────────────────────────────────────────

type Pending = InvoiceActionName | null;

function InvoiceDrawer({ id, onClose, onEdit, onOpen }: { id: string | null; onClose: () => void; onEdit: (i: Invoice) => void; onOpen: (id: string) => void }) {
  const q = useInvoice(id);
  const refresh = useFinRefresh();
  const qc = useQueryClient();
  const projectName = useProjectName();
  const [pending, setPending] = useState<Pending>(null);
  const [sendTo, setSendTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [paying, setPaying] = useState(false);
  const inv = q.data?.invoice;
  const kind: DocKind = inv?.kind ?? "invoice";
  const K = KIND[kind];

  useEffect(() => setSendTo(inv?.client.email ?? ""), [inv?.id, inv?.client.email]);

  const run = async (action: Exclude<Pending, null>, reason = "") => {
    if (!inv) return;
    setBusy(true);
    try {
      const r = await invoiceAction(inv.id, action, { to: sendTo, reason });
      toast.success(
        {
          issue: `Issued as ${r.number}`,
          send: `Sent ${r.number} to ${r.to}`,
          cancel: `${K.one} cancelled`,
          delete: "Draft deleted",
          convert: "Proforma draft made from this quotation. Check it, then Issue or Send.",
          decline: "Quotation marked as declined",
        }[action],
      );
      setPending(null);
      if (action === "delete") {
        onClose();
        qc.removeQueries({ queryKey: ["fin", "invoice", inv.id] });
      }
      await refresh();
      if (action === "convert" && r.proformaId) onOpen(r.proformaId);
    } catch (err) {
      toast.error(finError(err));
    } finally {
      setBusy(false);
    }
  };

  const open = inv && kind !== "quotation" && (inv.status === "issued" || inv.status === "partial");
  const quoteOpen = inv && kind === "quotation" && (inv.status === "draft" || inv.status === "issued");
  const made = q.data?.made ?? [];
  const link = (docId: string, label: string) => (
    <button type="button" className="font-mono text-xs text-accent hover:underline" onClick={() => onOpen(docId)}>
      {label}
    </button>
  );
  return (
    <Drawer
      open={!!id}
      onClose={onClose}
      width="max-w-2xl"
      title={inv ? (inv.number ?? `Draft ${K.one.toLowerCase()}`) : "Invoice"}
      subtitle={inv ? `${K.one} · ${inv.client.name} · ${projectName(inv.projectId)}` : undefined}
      actions={inv && <InvoiceBadge invoice={inv} />}
    >
      {q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : !inv ? (
        <Skeleton className="h-96 rounded-2xl" />
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            {inv.status === "draft" && (
              <>
                <Button size="sm" icon={<Pencil className="size-3.5" />} onClick={() => onEdit(inv)}>
                  Edit
                </Button>
                <Button size="sm" variant={kind === "quotation" ? undefined : "primary"} icon={<FileText className="size-3.5" />} onClick={() => setPending("issue")}>
                  Issue
                </Button>
              </>
            )}
            {quoteOpen && (
              <Button size="sm" variant="primary" icon={<ArrowRightLeft className="size-3.5" />} onClick={() => setPending("convert")}>
                Client agreed → Proforma
              </Button>
            )}
            {inv.status !== "cancelled" && (
              <Button size="sm" variant={inv.status === "draft" || kind === "quotation" ? undefined : "primary"} icon={<Send className="size-3.5" />} onClick={() => setPending("send")}>
                {inv.sentAt ? "Send again" : inv.status === "draft" ? "Issue & send" : "Send"}
              </Button>
            )}
            {open && (
              <Button size="sm" icon={<IndianRupee className="size-3.5" />} onClick={() => setPaying(true)}>
                Record payment
              </Button>
            )}
            <Button size="sm" icon={<Printer className="size-3.5" />} onClick={() => window.open(printUrl(inv.id), "_blank")}>
              Print / PDF
            </Button>
            {kind === "quotation" && inv.status === "issued" && (
              <Button size="sm" variant="ghost" icon={<XCircle className="size-3.5" />} onClick={() => setPending("decline")}>
                Declined
              </Button>
            )}
            {inv.status === "draft" ? (
              <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => setPending("delete")}>
                Delete
              </Button>
            ) : (
              inv.status !== "cancelled" &&
              inv.status !== "accepted" &&
              !inv.proformaId &&
              inv.paid === 0 && (
                <Button size="sm" variant="ghost" icon={<Ban className="size-3.5" />} onClick={() => setPending("cancel")}>
                  Cancel {K.one.toLowerCase()}
                </Button>
              )
            )}
          </div>

          {kind === "proforma" && (
            <p className="rounded-lg bg-surface-2/60 px-3 py-2 text-xs text-muted">
              A proforma asks for payment and is not counted as revenue. Each payment you record makes an invoice for exactly that amount.
            </p>
          )}

          <div className="grid grid-cols-2 gap-4 rounded-xl border border-border p-4 sm:grid-cols-4">
            <div>
              <p className="text-[11px] text-muted uppercase">Total</p>
              <p className="text-lg font-semibold tabular">{inr(inv.total)}</p>
            </div>
            {kind !== "quotation" && (
              <>
                <div>
                  <p className="text-[11px] text-muted uppercase">{kind === "proforma" ? "Received" : "Paid"}</p>
                  <p className="text-lg font-semibold text-emerald-600 tabular dark:text-emerald-400">{inr(inv.paid)}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted uppercase">Balance</p>
                  <p className={`text-lg font-semibold tabular ${inv.overdue ? "text-rose-600 dark:text-rose-400" : ""}`}>{inr(inv.status === "cancelled" ? 0 : inv.balance)}</p>
                </div>
              </>
            )}
            <div>
              <p className="text-[11px] text-muted uppercase">{K.due.replace(" date", "")}</p>
              <p className="text-sm font-medium">{fmtDate(inv.dueDate)}</p>
            </div>
          </div>

          <div className="rounded-lg border border-border px-4 py-1">
            <KV label={`${K.one} date`}>{fmtDate(inv.date)}</KV>
            <KV label="Bill to">
              <span className="text-right">
                {inv.client.name}
                {inv.client.gstin && <span className="block font-mono text-[11px] text-muted">{inv.client.gstin}</span>}
              </span>
            </KV>
            <KV label="Tax">{inv.tax === 0 ? "No GST (0%)" : inv.interState ? "IGST (other state)" : "CGST + SGST"}</KV>
            {inv.period && <KV label="Billing period">{inv.period}</KV>}
            {inv.quoteId && <KV label="From quotation">{link(inv.quoteId, inv.quoteNumber ?? "Quotation")}</KV>}
            {inv.convertedTo && <KV label="Proforma">{link(inv.convertedTo, "Open proforma")}</KV>}
            {inv.proformaId && <KV label="Paid against proforma">{link(inv.proformaId, inv.proformaNumber ?? "Proforma")}</KV>}
            {inv.sentAt && <KV label="Last sent">{`${new Date(inv.sentAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST → ${inv.sentTo ?? ""}`}</KV>}
            {inv.cancelReason && <KV label={inv.status === "declined" ? "Declined because" : "Cancel reason"}>{inv.cancelReason}</KV>}
          </div>

          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-surface-2/60 text-left text-[11px] text-muted uppercase">
                  <th className="px-3 py-2">Item</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-right">Rate</th>
                  <th className="px-3 py-2 text-right">GST</th>
                  <th className="px-3 py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {inv.lines.map((l, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2">
                      {l.description}
                      {l.sac && <span className="block text-[11px] text-muted">SAC {l.sac}</span>}
                    </td>
                    <td className="px-3 py-2 text-right tabular">{l.qty}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap tabular">{inr(l.rate)}</td>
                    <td className="px-3 py-2 text-right tabular">{l.gstRate}%</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap tabular">{inr(l.taxable)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="ml-auto max-w-xs">
            <Totals t={inv} />
          </div>

          {kind === "proforma" && (
            <div>
              <p className="mb-2 text-sm font-semibold">Invoices made from payments</p>
              {made.length === 0 ? (
                <p className="text-sm text-muted">None yet. Record a payment and its invoice appears here.</p>
              ) : (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {made.map((m) => (
                    <li key={m.id} className={`flex items-center justify-between gap-3 px-3 py-2 text-sm ${m.status === "cancelled" ? "opacity-50" : ""}`}>
                      <span>
                        {link(m.id, m.number ?? "Invoice")} · {fmtDate(m.date)}
                        {m.status === "cancelled" && <span className="text-rose-600"> · cancelled</span>}
                      </span>
                      <span className="font-medium tabular">{inr(m.total)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {kind !== "quotation" && (
            <div>
              <p className="mb-2 text-sm font-semibold">Payments</p>
              {q.data!.receipts.length === 0 ? (
                <p className="text-sm text-muted">No payments recorded.</p>
              ) : (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {q.data!.receipts.map((r) => (
                    <li key={r.id} className={`flex items-center justify-between gap-3 px-3 py-2 text-sm ${r.status === "cancelled" ? "opacity-50" : ""}`}>
                      <span>
                        <span className="font-mono text-xs">{r.number}</span> · {fmtDate(r.date)} · {r.mode.toUpperCase()}
                        {r.reference && <span className="text-muted"> · {r.reference}</span>}
                        {kind === "proforma" && r.invoiceId && r.invoiceNumber && <> · {link(r.invoiceId, r.invoiceNumber)}</>}
                        {r.status === "cancelled" && <span className="text-rose-600"> · cancelled</span>}
                      </span>
                      <span className="font-medium tabular">{inr(r.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={pending === "issue" || pending === "delete" || pending === "convert"}
        onClose={() => setPending(null)}
        onConfirm={() => run(pending as "issue" | "delete" | "convert")}
        loading={busy}
        tone={pending === "delete" ? "danger" : "primary"}
        title={pending === "delete" ? "Delete this draft?" : pending === "convert" ? "Client agreed? Make a proforma" : `Issue this ${K.one.toLowerCase()}?`}
        description={
          pending === "delete"
            ? `The draft is removed. Issued ${K.many.toLowerCase()} are never deleted, only cancelled.`
            : pending === "convert"
              ? "A proforma draft is made with the same client and items, and this quotation is marked Accepted. You can check the proforma, then Issue or Send it."
              : `It gets the next ${K.series} number and can no longer be edited. To change it later you cancel it and create a new one.`
        }
        confirmLabel={pending === "delete" ? "Delete draft" : pending === "convert" ? "Make proforma" : `Issue ${K.one.toLowerCase()}`}
      />
      <ConfirmDialog
        open={pending === "cancel" || pending === "decline"}
        onClose={() => setPending(null)}
        onConfirm={(reason) => run(pending as "cancel" | "decline", reason)}
        loading={busy}
        tone="danger"
        withReason
        reasonPlaceholder={pending === "decline" ? "Why did the client say no? (optional)" : "Why is it cancelled?"}
        title={pending === "decline" ? "Client declined this quotation?" : `Cancel this ${K.one.toLowerCase()}?`}
        description={
          pending === "decline"
            ? "It is marked Declined and stays in the list for the record."
            : "The number stays in the series, marked cancelled. It no longer counts as outstanding."
        }
        confirmLabel={pending === "decline" ? "Mark declined" : `Cancel ${K.one.toLowerCase()}`}
      />
      <Modal
        open={pending === "send"}
        onClose={() => setPending(null)}
        title={inv?.status === "draft" ? `Issue and email ${K.one.toLowerCase()}` : `Email ${K.one.toLowerCase()}`}
        description={`The client gets the ${K.one.toLowerCase()} in the email body. Replies go to your company email.`}
        footer={
          <>
            <Button onClick={() => setPending(null)}>Cancel</Button>
            <Button variant="primary" loading={busy} icon={<Mail className="size-4" />} disabled={!sendTo.trim()} onClick={() => run("send")}>
              Send
            </Button>
          </>
        }
      >
        <Field label="Send to">
          <Input type="email" value={sendTo} onChange={(e) => setSendTo(e.target.value)} />
        </Field>
      </Modal>
      {inv && <ReceiptModal open={paying} onClose={() => setPaying(false)} invoice={inv} />}
    </Drawer>
  );
}
