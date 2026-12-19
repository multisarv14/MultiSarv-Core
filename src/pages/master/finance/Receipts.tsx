import { Ban, Download, IndianRupee, Plus, Printer, Receipt as ReceiptIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { cancelReceipt, finError, fmtDate, inr, MODE_LABEL, todayIso, useFinRefresh, useReceipts, type PayMode, type Receipt } from "@/api/fin";
import { FilterField, FilterMenu } from "@/components/ui/FilterMenu";
import { DataTable, ErrorState, PageHeader, StatCard, type Column } from "@/components/ui/data";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Badge, Button, EmptyState, Input, Segmented, Select } from "@/components/ui/primitives";
import { downloadCsv } from "@/lib/utils";

import { ReceiptModal } from "./ReceiptModal";
import { ProjectLabel, ProjectSelect, useProjectName } from "./shared";

export const receiptPrintUrl = (id: string) => `${import.meta.env.BASE_URL}receipts/${id}/print`;

export function Receipts() {
  const list = useReceipts();
  const refresh = useFinRefresh();
  const projectName = useProjectName();
  const [adding, setAdding] = useState(false);
  const [cancelling, setCancelling] = useState<Receipt | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [project, setProject] = useState("");
  const [mode, setMode] = useState<PayMode | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [show, setShow] = useState<"active" | "cancelled">("active");

  const all = list.data ?? [];
  const term = q.trim().toLowerCase();
  const rows = all.filter(
    (r) =>
      r.status === show &&
      (!project || r.projectId === project) &&
      (!mode || r.mode === mode) &&
      (!from || r.date >= from) &&
      (!to || r.date <= to) &&
      (!term || [r.number, r.client.name, r.invoiceNumber, r.reference].some((v) => v?.toLowerCase().includes(term))),
  );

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

  const cancel = async (reason: string) => {
    if (!cancelling) return;
    setBusy(true);
    try {
      await cancelReceipt(cancelling.id, reason);
      toast.success(`Receipt ${cancelling.number} cancelled`);
      setCancelling(null);
      await refresh();
    } catch (err) {
      toast.error(finError(err));
    } finally {
      setBusy(false);
    }
  };

  const columns: Column<Receipt>[] = [
    { key: "number", header: "Receipt", sticky: true, cell: (r) => <span className="font-mono text-xs font-semibold whitespace-nowrap">{r.number}</span> },
    {
      key: "client",
      header: "Client",
      cell: (r) => (
        <div className="min-w-40">
          <p className="truncate font-medium">{r.client.name}</p>
          <p className="truncate text-[11px] text-muted"><ProjectLabel id={r.projectId} /></p>
        </div>
      ),
    },
    { key: "date", header: "Date", cell: (r) => <span className="text-xs whitespace-nowrap">{fmtDate(r.date)}</span> },
    {
      key: "invoice",
      header: "Invoice",
      hideSm: true,
      cell: (r) => (r.invoiceNumber ? <span className="font-mono text-xs">{r.invoiceNumber}</span> : <Badge tone="violet">Advance</Badge>),
    },
    {
      key: "mode",
      header: "Mode",
      hideSm: true,
      cell: (r) => (
        <span className="text-xs whitespace-nowrap">
          {MODE_LABEL[r.mode]}
          {r.reference && <span className="block text-[11px] text-muted">{r.reference}</span>}
        </span>
      ),
    },
    { key: "amount", header: "Amount", className: "text-right", cell: (r) => <span className="font-medium whitespace-nowrap tabular">{inr(r.amount)}</span> },
    {
      key: "act",
      header: "",
      className: "text-right",
      cell: (r) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button size="icon" variant="ghost" className="size-8" title="Print / PDF" onClick={() => window.open(receiptPrintUrl(r.id), "_blank")}>
            <Printer className="size-4" />
          </Button>
          {r.status === "active" && (
            <Button size="icon" variant="ghost" className="size-8" title="Cancel receipt" onClick={() => setCancelling(r)}>
              <Ban className="size-4" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Receipts"
        description="Payments received, linked to invoices. Numbered RCT/FY/0001."
        actions={
          <>
            <Button
              icon={<Download className="size-4" />}
              disabled={rows.length === 0}
              onClick={() =>
                downloadCsv(
                  "receipts.csv",
                  rows.map((r) => ({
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
                  })),
                )
              }
            >
              CSV
            </Button>
            <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>
              New receipt
            </Button>
          </>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard index={0} tone="green" label="Received this month" value={inr(stats.month)} icon={<IndianRupee className="size-4" />} loading={list.isLoading} />
        <StatCard index={1} label="Received today" value={inr(stats.today)} icon={<ReceiptIcon className="size-4" />} loading={list.isLoading} />
        <StatCard index={2} tone="violet" label="Advances (no invoice)" value={inr(stats.advances)} icon={<IndianRupee className="size-4" />} loading={list.isLoading} />
        <StatCard index={3} tone="blue" label="Total of list below" value={inr(stats.filtered)} icon={<IndianRupee className="size-4" />} loading={list.isLoading} />
      </div>

      {/* Ekach oli: tabs, search ani Filters (project, mode, date). */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented
          value={show}
          onChange={setShow}
          options={[
            { value: "active", label: "Receipts", count: all.filter((r) => r.status === "active").length },
            { value: "cancelled", label: "Cancelled", count: all.filter((r) => r.status === "cancelled").length },
          ]}
        />
        {/* Search sits after the tabs; the Filter button alone at the far right (ml-auto inside FilterMenu). */}
        <div className="flex w-full min-w-0 items-center gap-2 sm:contents">
          <div className="min-w-0 flex-1 sm:w-60 sm:flex-none">
            <Input value={q} placeholder="Search number, client, invoice, UTR" onChange={(e) => setQ(e.target.value)} />
          </div>
          <FilterMenu
            active={(project ? 1 : 0) + (mode ? 1 : 0) + (from || to ? 1 : 0)}
            onReset={() => {
              setProject("");
              setMode("");
              setFrom("");
              setTo("");
            }}
          >
            <FilterField label="Project">
              <ProjectSelect className="w-full" value={project} onChange={setProject} allLabel="All projects" />
            </FilterField>
            <FilterField label="Mode">
              <Select value={mode} onChange={(e) => setMode(e.target.value as PayMode | "")} aria-label="Mode">
                <option value="">All modes</option>
                {Object.entries(MODE_LABEL).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Date">
              <div className="flex items-center gap-1.5">
                <Input type="date" className="min-w-0 flex-1" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
                <span className="text-xs text-muted">–</span>
                <Input type="date" className="min-w-0 flex-1" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
              </div>
            </FilterField>
          </FilterMenu>
        </div>
      </div>

      {list.error ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          loading={list.isLoading}
          onRowClick={(r) => window.open(receiptPrintUrl(r.id), "_blank")}
          card={(r) => (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold">{r.number}</span>
                <span className="font-semibold tabular">{inr(r.amount)}</span>
              </div>
              <p className="truncate text-sm font-medium">{r.client.name}</p>
              <p className="text-xs text-muted">
                {fmtDate(r.date)} · {MODE_LABEL[r.mode]} · {r.invoiceNumber ?? "Advance"}
              </p>
            </div>
          )}
          empty={
            <EmptyState
              icon={<ReceiptIcon className="size-5" />}
              title={all.length ? "No receipts match these filters" : "No receipts yet"}
              description={all.length ? undefined : "Record a payment here, or use Record payment on an invoice."}
            />
          }
        />
      )}

      <ReceiptModal open={adding} onClose={() => setAdding(false)} />
      <ConfirmDialog
        open={!!cancelling}
        onClose={() => setCancelling(null)}
        onConfirm={cancel}
        loading={busy}
        tone="danger"
        withReason
        reasonPlaceholder="Why is it cancelled? (bounced cheque, wrong entry…)"
        title={`Cancel receipt ${cancelling?.number ?? ""}?`}
        description="The invoice balance goes back up and the Accounts income entry is removed. The number stays in the series as cancelled."
        confirmLabel="Cancel receipt"
      />
    </>
  );
}
