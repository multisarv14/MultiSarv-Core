import { CalendarClock, CreditCard, FilePlus2, Pencil, Plus, Receipt, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import {
  CYCLE_LABEL,
  finError,
  fmtDate,
  generateInvoice,
  GST_RATES,
  inr,
  savePlan,
  stateName,
  todayIso,
  useClients,
  useFinRefresh,
  usePlans,
  useSummary,
  type Client,
  type Cycle,
  type Plan,
  type ProjectFin,
} from "@/api/fin";
import { DataTable, ErrorState, PageHeader, StatCard, type Column } from "@/components/ui/data";
import { Modal } from "@/components/ui/overlay";
import { Badge, Button, EmptyState, Input, Segmented, Select, Textarea } from "@/components/ui/primitives";
import { useRegProjects } from "@/api/registry";
import { MULTISARV_PROJECT, useProjects } from "@/context/projects";

import { ClientModal, ClientSelect, Field, ProjectLabel, ProjectSelect, useProjectName } from "./shared";

type Tab = "overview" | "plans" | "clients";

/** Project cha billing status: overdue > due > active > none. */
function statusOf(p: ProjectFin | undefined): { label: string; tone: "red" | "amber" | "green" | "neutral" } {
  if (!p) return { label: "No billing", tone: "neutral" };
  if (p.overdue > 0) return { label: "Overdue", tone: "red" };
  if (p.due > 0 || p.outstanding > 0) return { label: "Due", tone: "amber" };
  if (p.plans > 0) return { label: "Active", tone: "green" };
  return { label: "No billing", tone: "neutral" };
}

export function Billing() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "overview";
  const setTab = (t: Tab) => setParams(t === "overview" ? {} : { tab: t }, { replace: true });
  const plans = usePlans();
  const [editing, setEditing] = useState<Plan | "new" | null>(null);
  const [client, setClient] = useState<Client | "new" | null>(null);

  return (
    <>
      <PageHeader
        title="Billing"
        description="Plans and subscriptions for every project, their billing status, and the clients you bill."
        actions={
          <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => (tab === "clients" ? setClient("new") : setEditing("new"))}>
            {tab === "clients" ? "New client" : "New plan"}
          </Button>
        }
      />
      <Segmented
        className="mb-4"
        value={tab}
        onChange={setTab}
        options={[
          { value: "overview", label: "By project" },
          { value: "plans", label: "Plans", count: plans.data?.filter((p) => p.status === "active").length },
          { value: "clients", label: "Clients" },
        ]}
      />
      {tab === "overview" ? <Overview /> : tab === "plans" ? <Plans onEdit={setEditing} /> : <Clients onEdit={setClient} />}
      <PlanModal plan={editing === "new" ? null : editing} open={!!editing} onClose={() => setEditing(null)} />
      <ClientModal open={!!client} client={client === "new" ? null : client} onClose={() => setClient(null)} />
    </>
  );
}

// ── By project ───────────────────────────────────────────────────────

function Overview() {
  const s = useSummary();
  const projects = useProjects();
  const navigate = useNavigate();
  const data = s.data?.projects ?? {};
  // One list: panel projects + MultiSarv Core + registry projects (Maha Passport, TheAutoMesh …) + any id that already has billing.
  // The registry call needs registry access; if it is refused the list still shows the other sources.
  const reg = useRegProjects();
  const merged = new Map<string, string>();
  for (const p of [MULTISARV_PROJECT, ...projects]) merged.set(p.id, p.name);
  for (const p of reg.data?.projects ?? []) if (!merged.has(p.id)) merged.set(p.id, p.name);
  for (const id of Object.keys(data)) if (id && !merged.has(id)) merged.set(id, id);
  const rows = [...[...merged].map(([id, name]) => ({ id, name })), ...(data[""] ? [{ id: "", name: "General (no project)" }] : [])];
  const totals = Object.values(data).reduce(
    (a, p) => ({ outstanding: a.outstanding + p.outstanding, overdue: a.overdue + p.overdue, invoiced: a.invoiced + p.invoiced, due: a.due + p.due }),
    { outstanding: 0, overdue: 0, invoiced: 0, due: 0 },
  );

  const columns: Column<{ id: string; name: string }>[] = [
    { key: "name", header: "Project", sticky: true, cell: (r) => <span className="font-medium whitespace-nowrap">{r.id ? <ProjectLabel id={r.id} /> : r.name}</span> },
    {
      key: "status",
      header: "Status",
      cell: (r) => {
        const st = statusOf(data[r.id]);
        return (
          <Badge tone={st.tone} dot>
            {st.label}
          </Badge>
        );
      },
    },
    { key: "plans", header: "Active plans", hideSm: true, className: "text-right", cell: (r) => <span className="tabular">{data[r.id]?.plans ?? 0}</span> },
    { key: "invoiced", header: "Invoiced (FY)", hideSm: true, className: "text-right", cell: (r) => <span className="whitespace-nowrap tabular">{inr(data[r.id]?.invoiced)}</span> },
    { key: "outstanding", header: "Outstanding", className: "text-right", cell: (r) => <span className="font-medium whitespace-nowrap tabular">{inr(data[r.id]?.outstanding)}</span> },
    {
      key: "overdue",
      header: "Overdue",
      className: "text-right",
      cell: (r) => <span className={`whitespace-nowrap tabular ${data[r.id]?.overdue ? "text-rose-600 dark:text-rose-400" : "text-muted"}`}>{inr(data[r.id]?.overdue)}</span>,
    },
  ];

  if (s.error) return <ErrorState error={s.error} onRetry={() => s.refetch()} />;
  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard index={0} label="Outstanding" value={inr(totals.outstanding)} icon={<CreditCard className="size-4" />} loading={s.isLoading} onClick={() => navigate("/invoicing")} />
        <StatCard index={1} tone="red" label="Overdue" value={inr(totals.overdue)} icon={<CalendarClock className="size-4" />} loading={s.isLoading} onClick={() => navigate("/invoicing")} />
        <StatCard index={2} tone="green" label="Invoiced this FY" value={inr(totals.invoiced)} icon={<Receipt className="size-4" />} loading={s.isLoading} />
        <StatCard index={3} tone="amber" label="Plans due to bill" value={String(totals.due)} icon={<FilePlus2 className="size-4" />} loading={s.isLoading} />
      </div>
      <DataTable columns={columns} rows={rows} rowKey={(r) => r.id || "general"} loading={s.isLoading} />
      <p className="mt-3 text-xs text-muted">
        Overdue = issued invoices past their due date. Due = a plan's next bill date has come, or an invoice is unpaid. Open{" "}
        <button type="button" className="text-accent hover:underline" onClick={() => navigate("/invoicing")}>
          Invoicing
        </button>{" "}
        or{" "}
        <button type="button" className="text-accent hover:underline" onClick={() => navigate("/receipts")}>
          Receipts
        </button>{" "}
        for the details.
      </p>
    </>
  );
}

// ── Plans ────────────────────────────────────────────────────────────

function Plans({ onEdit }: { onEdit: (p: Plan) => void }) {
  const list = usePlans();
  const refresh = useFinRefresh();
  const navigate = useNavigate();
  const projectName = useProjectName();
  const [busy, setBusy] = useState<string | null>(null);
  const today = todayIso();

  const generate = async (p: Plan) => {
    setBusy(p.id);
    try {
      const { invoiceId } = await generateInvoice(p.id);
      toast.success("Draft invoice created — review and send it");
      await refresh();
      navigate(`/invoicing?open=${invoiceId}`);
    } catch (err) {
      toast.error(finError(err));
    } finally {
      setBusy(null);
    }
  };

  const columns: Column<Plan>[] = [
    {
      key: "name",
      header: "Plan",
      sticky: true,
      cell: (p) => (
        <div className="min-w-40">
          <p className="truncate font-medium">{p.name}</p>
          <p className="truncate text-[11px] text-muted">
            {p.clientName} · {projectName(p.projectId)}
          </p>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      className: "text-right",
      cell: (p) => (
        <span className="whitespace-nowrap tabular">
          {inr(p.amount)} <span className="text-[11px] text-muted">+{p.gstRate}%</span>
        </span>
      ),
    },
    { key: "cycle", header: "Cycle", hideSm: true, cell: (p) => <span className="text-xs">{CYCLE_LABEL[p.cycle]}</span> },
    {
      key: "next",
      header: "Next bill",
      cell: (p) => (
        <span className={`text-xs whitespace-nowrap ${p.status === "active" && p.nextBillDate <= today ? "font-semibold text-amber-600 dark:text-amber-400" : ""}`}>
          {p.status === "active" ? fmtDate(p.nextBillDate) : "—"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      hideSm: true,
      cell: (p) => (
        <Badge tone={p.status === "active" ? "green" : p.status === "paused" ? "amber" : "neutral"} dot>
          {p.status[0].toUpperCase() + p.status.slice(1)}
        </Badge>
      ),
    },
    {
      key: "act",
      header: "",
      className: "text-right",
      cell: (p) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {p.status === "active" && (
            <Button size="sm" variant={p.nextBillDate <= today ? "primary" : "ghost"} loading={busy === p.id} icon={<FilePlus2 className="size-3.5" />} onClick={() => generate(p)}>
              Generate invoice
            </Button>
          )}
          <Button size="icon" variant="ghost" className="size-8" title="Edit plan" onClick={() => onEdit(p)}>
            <Pencil className="size-4" />
          </Button>
        </div>
      ),
    },
  ];

  if (list.error) return <ErrorState error={list.error} onRetry={() => list.refetch()} />;
  return (
    <DataTable
      columns={columns}
      rows={list.data ?? []}
      rowKey={(p) => p.id}
      loading={list.isLoading}
      onRowClick={onEdit}
      card={(p) => (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-medium">{p.name}</span>
            <span className="tabular">{inr(p.amount)}</span>
          </div>
          <p className="text-xs text-muted">
            {p.clientName} · {CYCLE_LABEL[p.cycle]} · next {fmtDate(p.nextBillDate)}
          </p>
        </div>
      )}
      empty={
        <EmptyState
          icon={<CreditCard className="size-5" />}
          title="No billing plans yet"
          description="Add a plan per project or client (for example monthly maintenance). Each bill date you generate a draft invoice from it."
        />
      }
    />
  );
}

const CYCLES = Object.keys(CYCLE_LABEL) as Cycle[];

function PlanModal({ plan, open, onClose }: { plan: Plan | null; open: boolean; onClose: () => void }) {
  const refresh = useFinRefresh();
  const [f, setF] = useState({
    name: "",
    clientId: "",
    projectId: "",
    description: "",
    sac: "998314",
    amount: "",
    gstRate: 18,
    cycle: "monthly" as Cycle,
    startDate: todayIso(),
    nextBillDate: todayIso(),
    dueDays: 15,
    status: "active" as Plan["status"],
  });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setF(
      plan
        ? { ...plan, amount: String(plan.amount) }
        : { name: "", clientId: "", projectId: "", description: "", sac: "998314", amount: "", gstRate: 18, cycle: "monthly", startDate: todayIso(), nextBillDate: todayIso(), dueDays: 15, status: "active" },
    );
  }, [open, plan]);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  const save = async () => {
    setBusy(true);
    try {
      await savePlan(plan?.id ?? null, { ...f, amount: Number(f.amount), nextBillDate: plan ? f.nextBillDate : f.startDate });
      toast.success(plan ? "Plan updated" : "Plan added");
      await refresh();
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
      title={plan ? "Edit plan" : "New billing plan"}
      description="A recurring charge. On each bill date use Generate invoice to create the draft."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!f.name.trim() || !f.clientId || !(Number(f.amount) > 0)} onClick={save}>
            Save plan
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Plan name *" className="sm:col-span-2">
          <Input value={f.name} placeholder="e.g. NOAI hosting & maintenance" onChange={(e) => set("name", e.target.value)} />
        </Field>
        <Field label="Client *" className="sm:col-span-2">
          <ClientSelect
            value={f.clientId}
            projectId={f.projectId}
            onChange={(c) => setF((x) => ({ ...x, clientId: c?.id ?? "", projectId: x.projectId || c?.projectId || "" }))}
          />
        </Field>
        <Field label="Project">
          <ProjectSelect className="w-full" value={f.projectId} onChange={(v) => set("projectId", v)} />
        </Field>
        <Field label="Billing cycle *">
          <Select className="w-full" value={f.cycle} onChange={(e) => set("cycle", e.target.value as Cycle)}>
            {CYCLES.map((c) => (
              <option key={c} value={c}>
                {CYCLE_LABEL[c]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Amount per cycle (₹, before GST) *">
          <Input type="number" min="0" step="0.01" value={f.amount} onChange={(e) => set("amount", e.target.value)} />
        </Field>
        <Field label="GST">
          <Select className="w-full" value={f.gstRate} onChange={(e) => set("gstRate", Number(e.target.value))}>
            {GST_RATES.map((r) => (
              <option key={r} value={r}>
                {r}%
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Start date *">
          <Input type="date" value={f.startDate} onChange={(e) => set("startDate", e.target.value)} />
        </Field>
        {plan ? (
          <Field label="Next bill date">
            <Input type="date" value={f.nextBillDate} onChange={(e) => set("nextBillDate", e.target.value)} />
          </Field>
        ) : (
          <Field label="Payment due (days after invoice)">
            <Input type="number" min="0" max="365" value={f.dueDays} onChange={(e) => set("dueDays", Number(e.target.value))} />
          </Field>
        )}
        <Field label="SAC / HSN">
          <Input value={f.sac} onChange={(e) => set("sac", e.target.value)} />
        </Field>
        {plan && (
          <Field label="Status">
            <Select className="w-full" value={f.status} onChange={(e) => set("status", e.target.value as Plan["status"])}>
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="cancelled">Cancelled</option>
            </Select>
          </Field>
        )}
        <Field label="Line description (on invoice)" className="sm:col-span-2">
          <Textarea className="min-h-16" value={f.description} onChange={(e) => set("description", e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

// ── Clients ──────────────────────────────────────────────────────────

function Clients({ onEdit }: { onEdit: (c: Client) => void }) {
  const list = useClients();
  const projectName = useProjectName();
  const [q, setQ] = useState("");
  const term = q.trim().toLowerCase();
  const rows = (list.data ?? []).filter((c) => !term || [c.name, c.gstin, c.email, c.phone].some((v) => v?.toLowerCase().includes(term)));

  const columns: Column<Client>[] = [
    { key: "name", header: "Client", sticky: true, cell: (c) => <span className="font-medium">{c.name}</span> },
    { key: "project", header: "Project", cell: (c) => <span className="text-xs"><ProjectLabel id={c.projectId} /></span> },
    { key: "gstin", header: "GSTIN", hideSm: true, cell: (c) => <span className="font-mono text-xs">{c.gstin || "—"}</span> },
    { key: "state", header: "State", hideSm: true, cell: (c) => <span className="text-xs">{stateName(c.stateCode) || c.state || "—"}</span> },
    { key: "email", header: "Email", hideMd: true, cell: (c) => <span className="text-xs">{c.email || "—"}</span> },
    {
      key: "active",
      header: "Status",
      cell: (c) => (
        <Badge tone={c.active ? "green" : "neutral"} dot>
          {c.active ? "Active" : "Inactive"}
        </Badge>
      ),
    },
  ];

  if (list.error) return <ErrorState error={list.error} onRetry={() => list.refetch()} />;
  return (
    <>
      <div className="mb-3 w-full sm:w-64">
        <Input value={q} placeholder="Search name, GSTIN, email" onChange={(e) => setQ(e.target.value)} />
      </div>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(c) => c.id}
        loading={list.isLoading}
        onRowClick={onEdit}
        card={(c) => (
          <div>
            <p className="font-medium">{c.name}</p>
            <p className="text-xs text-muted">
              {projectName(c.projectId)}
              {c.gstin && ` · ${c.gstin}`}
            </p>
          </div>
        )}
        empty={<EmptyState icon={<Users className="size-5" />} title="No clients yet" description="Add the companies or people you bill." />}
      />
    </>
  );
}
