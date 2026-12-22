import { ArrowDownLeft, ArrowUpRight, Download, Landmark, Pencil, Plus, Scale, Trash2, Wallet } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import {
  deleteEntry,
  finError,
  fmtDate,
  inr,
  saveAccount,
  saveEntry,
  todayIso,
  useAccounts,
  useEntries,
  useFinRefresh,
  useSummary,
  type Account,
  type Entry,
} from "@/api/fin";
import { DataTable, ErrorState, PageHeader, StatCard, type Column } from "@/components/ui/data";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { FilterMenu } from "@/components/ui/FilterMenu";
import { Badge, Button, Card, EmptyState, Input, Segmented, Select, Skeleton, Textarea, Toggle } from "@/components/ui/primitives";
import { useProjects } from "@/context/projects";
import { downloadCsv } from "@/lib/utils";

import { Field, ProjectLabel, ProjectSelect, useProjectName } from "./shared";

type Tab = "overview" | "ledger" | "accounts";

const INCOME_CATS = ["Sales / Invoice receipts", "Other income", "Interest", "Investment / Capital", "Refund received"];
const EXPENSE_CATS = ["Salaries", "Cloud & hosting", "Software subscriptions", "Rent", "Marketing", "Travel", "Professional fees", "Taxes & GST paid", "Bank charges", "Office & admin", "Other expense"];

export function Accounts() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "overview";
  const setTab = (t: Tab) => setParams(t === "overview" ? {} : { tab: t }, { replace: true });
  const [entry, setEntry] = useState<Entry | "income" | "expense" | null>(null);
  const [account, setAccount] = useState<Account | "new" | null>(null);
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null);

  return (
    <>
      <PageHeader
        title="Accounts"
        description="Income, expenses and bank / cash balances across all projects. Receipts post here automatically."
        actions={
          tab === "accounts" ? (
            <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setAccount("new")}>
              New account
            </Button>
          ) : (
            <>
              <Button icon={<ArrowUpRight className="size-4" />} onClick={() => setEntry("expense")}>
                Add expense
              </Button>
              <Button variant="primary" icon={<ArrowDownLeft className="size-4" />} onClick={() => setEntry("income")}>
                Add income
              </Button>
            </>
          )
        }
      />
      {/* Tabs ani (P&L madhe) period ekach olit. */}
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "overview", label: "Profit & loss" },
            { value: "ledger", label: "Ledger" },
            { value: "accounts", label: "Bank & cash" },
          ]}
        />
        <div ref={setToolbar} className="ml-auto flex flex-wrap items-center gap-2 empty:hidden" />
      </div>
      {tab === "overview" ? <Overview toolbar={toolbar} /> : tab === "ledger" ? <Ledger onEdit={setEntry} /> : <AccountList onEdit={setAccount} />}
      <EntryModal entry={typeof entry === "object" ? entry : null} type={typeof entry === "string" ? entry : undefined} open={!!entry} onClose={() => setEntry(null)} />
      <AccountModal account={account === "new" ? null : account} open={!!account} onClose={() => setAccount(null)} />
    </>
  );
}

// ── Profit & loss ────────────────────────────────────────────────────

function Overview({ toolbar }: { toolbar: HTMLElement | null }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const s = useSummary(from || undefined, to || undefined);
  const accounts = useAccounts();
  const projects = useProjects();
  const d = s.data;

  const totals = useMemo(() => {
    const ps = Object.values(d?.projects ?? {});
    const income = ps.reduce((a, p) => a + p.income, 0);
    const expense = ps.reduce((a, p) => a + p.expense, 0);
    return { income, expense, net: income - expense };
  }, [d]);
  const cash = (accounts.data ?? []).reduce((a, x) => a + x.balance, 0);
  const projectRows = [...projects.map((p) => p.id), ""].filter((id) => d?.projects[id]).map((id) => ({ id, ...d!.projects[id] }));

  if (s.error) return <ErrorState error={s.error} onRetry={() => s.refetch()} />;
  return (
    <div className="space-y-5">
      {toolbar &&
        createPortal(
          <>
            <FilterMenu
              className="ml-0"
              active={(from ? 1 : 0) + (to ? 1 : 0)}
              onReset={() => {
                setFrom("");
                setTo("");
              }}
            >
              <label className="block text-xs text-muted">
                From
                <Input type="date" className="mt-1 w-full" value={from || d?.from || ""} onChange={(e) => setFrom(e.target.value)} aria-label="From" title="From (default: start of this financial year)" />
              </label>
              <label className="block text-xs text-muted">
                To
                <Input type="date" className="mt-1 w-full" value={to || d?.to || ""} onChange={(e) => setTo(e.target.value)} aria-label="To" title="To (default: today)" />
              </label>
            </FilterMenu>
            {d && (
              <Button
                size="icon"
                title="Monthly CSV"
                aria-label="Monthly CSV"
                icon={<Download className="size-4" />}
                onClick={() =>
                  downloadCsv(
                    `pnl-${d.from}-to-${d.to}.csv`,
                    d.months.map((m) => ({ month: m.month, income: m.income, expense: m.expense, net: m.net })),
                  )
                }
              />
            )}
          </>,
          toolbar,
        )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard index={0} tone="green" label="Income" value={inr(totals.income)} icon={<ArrowDownLeft className="size-4" />} loading={s.isLoading} />
        <StatCard index={1} tone="red" label="Expenses" value={inr(totals.expense)} icon={<ArrowUpRight className="size-4" />} loading={s.isLoading} />
        <StatCard index={2} tone={totals.net >= 0 ? "blue" : "amber"} label={totals.net >= 0 ? "Net profit" : "Net loss"} value={inr(Math.abs(totals.net))} icon={<Scale className="size-4" />} loading={s.isLoading} />
        <StatCard index={3} label="Bank & cash balance" value={inr(cash)} icon={<Landmark className="size-4" />} loading={accounts.isLoading} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <p className="border-b border-border px-4 py-3 text-sm font-semibold">Profit & loss by project</p>
          {s.isLoading ? (
            <Skeleton className="m-4 h-40" />
          ) : projectRows.length === 0 ? (
            <EmptyState title="No entries in this period" />
          ) : (
            <div className="table-scroll overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-surface-2/60 text-left text-[11px] text-muted uppercase">
                    <th className="px-4 py-2">Project</th>
                    <th className="px-4 py-2 text-right">Income</th>
                    <th className="px-4 py-2 text-right">Expense</th>
                    <th className="px-4 py-2 text-right">Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {projectRows.map((p) => (
                    <tr key={p.id || "general"}>
                      <td className="px-4 py-2 font-medium whitespace-nowrap">
                        <ProjectLabel id={p.id} />
                      </td>
                      <td className="px-4 py-2 text-right whitespace-nowrap tabular">{inr(p.income)}</td>
                      <td className="px-4 py-2 text-right whitespace-nowrap tabular">{inr(p.expense)}</td>
                      <td className={`px-4 py-2 text-right font-medium whitespace-nowrap tabular ${p.income - p.expense < 0 ? "text-rose-600 dark:text-rose-400" : ""}`}>{inr(p.income - p.expense)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="overflow-hidden">
          <p className="border-b border-border px-4 py-3 text-sm font-semibold">Month by month</p>
          {s.isLoading ? (
            <Skeleton className="m-4 h-40" />
          ) : !d?.months.length ? (
            <EmptyState title="No entries in this period" />
          ) : (
            <div className="table-scroll overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-surface-2/60 text-left text-[11px] text-muted uppercase">
                    <th className="px-4 py-2">Month</th>
                    <th className="px-4 py-2 text-right">Income</th>
                    <th className="px-4 py-2 text-right">Expense</th>
                    <th className="px-4 py-2 text-right">Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {d.months.map((m) => (
                    <tr key={m.month}>
                      <td className="px-4 py-2 whitespace-nowrap">{new Date(`${m.month}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}</td>
                      <td className="px-4 py-2 text-right whitespace-nowrap tabular">{inr(m.income)}</td>
                      <td className="px-4 py-2 text-right whitespace-nowrap tabular">{inr(m.expense)}</td>
                      <td className={`px-4 py-2 text-right font-medium whitespace-nowrap tabular ${m.net < 0 ? "text-rose-600 dark:text-rose-400" : ""}`}>{inr(m.net)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {!!d?.categories.length && (
        <Card className="p-4">
          <p className="mb-3 text-sm font-semibold">By category</p>
          <div className="grid gap-x-8 gap-y-1 sm:grid-cols-2">
            {d.categories
              .sort((a, b) => b.amount - a.amount)
              .map((c) => (
                <div key={`${c.type}:${c.category}`} className="flex justify-between border-b border-border/60 py-1.5 text-sm">
                  <span>
                    <Badge tone={c.type === "income" ? "green" : "red"}>{c.type === "income" ? "In" : "Out"}</Badge> {c.category}
                  </span>
                  <span className="tabular">{inr(c.amount)}</span>
                </div>
              ))}
          </div>
        </Card>
      )}
    </div>
  );
}

// ── Ledger ───────────────────────────────────────────────────────────

function Ledger({ onEdit }: { onEdit: (e: Entry) => void }) {
  const list = useEntries();
  const accounts = useAccounts();
  const refresh = useFinRefresh();
  const projectName = useProjectName();
  const [accountId, setAccountId] = useState("");
  const [project, setProject] = useState("");
  const [type, setType] = useState<"" | "income" | "expense">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [q, setQ] = useState("");
  const [deleting, setDeleting] = useState<Entry | null>(null);
  const [busy, setBusy] = useState(false);
  const accName = (id: string) => accounts.data?.find((a) => a.id === id)?.name ?? "—";

  // Ekach account nivadla ki running balance (opening + jasjase entries).
  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    const filtered = (list.data ?? []).filter(
      (e) =>
        (!accountId || e.accountId === accountId) &&
        (!project || e.projectId === project) &&
        (!type || e.type === type) &&
        (!from || e.date >= from) &&
        (!to || e.date <= to) &&
        (!term || [e.category, e.description, e.reference].some((v) => v?.toLowerCase().includes(term))),
    );
    if (!accountId) return filtered.map((e) => ({ ...e, running: null as number | null }));
    const acc = accounts.data?.find((a) => a.id === accountId);
    let bal = acc?.opening ?? 0;
    const asc = (list.data ?? []).filter((e) => e.accountId === accountId).sort((a, b) => a.date.localeCompare(b.date) || String(a.createdAt).localeCompare(String(b.createdAt)));
    const running = new Map<string, number>();
    for (const e of asc) {
      bal += e.type === "income" ? e.amount : -e.amount;
      running.set(e.id, Math.round(bal * 100) / 100);
    }
    return filtered.map((e) => ({ ...e, running: running.get(e.id) ?? null }));
  }, [list.data, accounts.data, accountId, project, type, from, to, q]);

  const remove = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await deleteEntry(deleting.id);
      toast.success("Entry deleted");
      setDeleting(null);
      await refresh();
    } catch (err) {
      toast.error(finError(err));
    } finally {
      setBusy(false);
    }
  };

  type Row = (typeof rows)[number];
  const columns: Column<Row>[] = [
    { key: "date", header: "Date", sticky: true, cell: (e) => <span className="text-xs whitespace-nowrap">{fmtDate(e.date)}</span> },
    {
      key: "desc",
      header: "Details",
      cell: (e) => (
        <div className="min-w-48">
          <p className="truncate font-medium">{e.category}</p>
          <p className="truncate text-[11px] text-muted">
            {[e.description, projectName(e.projectId), e.reference].filter(Boolean).join(" · ")}
          </p>
        </div>
      ),
    },
    { key: "account", header: "Account", hideSm: true, cell: (e) => <span className="text-xs whitespace-nowrap">{accName(e.accountId)}</span> },
    {
      key: "in",
      header: "In",
      className: "text-right",
      cell: (e) => (e.type === "income" ? <span className="whitespace-nowrap text-emerald-600 tabular dark:text-emerald-400">{inr(e.amount)}</span> : null),
    },
    {
      key: "out",
      header: "Out",
      className: "text-right",
      cell: (e) => (e.type === "expense" ? <span className="whitespace-nowrap text-rose-600 tabular dark:text-rose-400">{inr(e.amount)}</span> : null),
    },
    ...(accountId ? [{ key: "bal", header: "Balance", className: "text-right", cell: (e: Row) => <span className="whitespace-nowrap tabular">{inr(e.running)}</span> }] : []),
    {
      key: "act",
      header: "",
      className: "text-right",
      cell: (e) =>
        e.source === "receipt" ? (
          <Badge tone="blue">Receipt</Badge>
        ) : (
          <div className="flex justify-end gap-1" onClick={(ev) => ev.stopPropagation()}>
            <Button size="icon" variant="ghost" className="size-8" title="Edit" onClick={() => onEdit(e)}>
              <Pencil className="size-4" />
            </Button>
            <Button size="icon" variant="ghost" className="size-8" title="Delete" onClick={() => setDeleting(e)}>
              <Trash2 className="size-4" />
            </Button>
          </div>
        ),
    },
  ];

  if (list.error) return <ErrorState error={list.error} onRetry={() => list.refetch()} />;
  const inSum = rows.filter((r) => r.type === "income").reduce((a, r) => a + r.amount, 0);
  const outSum = rows.filter((r) => r.type === "expense").reduce((a, r) => a + r.amount, 0);
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="w-full sm:w-56">
          <Input value={q} placeholder="Search category, details, ref" onChange={(e) => setQ(e.target.value)} />
        </div>
        <Button
          size="sm"
          className="ml-auto"
          icon={<Download className="size-3.5" />}
          disabled={!rows.length}
          onClick={() =>
            downloadCsv(
              "ledger.csv",
              rows.map((e) => ({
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
              })),
            )
          }
        >
          CSV
        </Button>
        {/* ONE Filter button at the far right: account, project, type and dates. */}
        <FilterMenu
          className="ml-0"
          active={[accountId, project, type, from || to].filter(Boolean).length}
          onReset={() => {
            setAccountId("");
            setProject("");
            setType("");
            setFrom("");
            setTo("");
          }}
        >
          <Select value={accountId} onChange={(e) => setAccountId(e.target.value)} aria-label="Account">
            <option value="">All accounts</option>
            {(accounts.data ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
          <ProjectSelect className="w-full" value={project} onChange={setProject} allLabel="All projects" />
          <Select value={type} onChange={(e) => setType(e.target.value as typeof type)} aria-label="Type">
            <option value="">Income & expense</option>
            <option value="income">Income</option>
            <option value="expense">Expense</option>
          </Select>
          <div className="flex items-center gap-1.5 text-xs text-muted">
            <Input type="date" className="min-w-0 flex-1" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
            <span>–</span>
            <Input type="date" className="min-w-0 flex-1" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
          </div>
        </FilterMenu>
      </div>
      <p className="mb-2 text-xs text-muted">
        In {inr(inSum)} · Out {inr(outSum)} · Net {inr(inSum - outSum)}
        {!accountId && " — pick one account to see its running balance"}
      </p>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(e) => e.id}
        loading={list.isLoading}
        card={(e) => (
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{e.category}</p>
              <p className="truncate text-xs text-muted">
                {fmtDate(e.date)} · {accName(e.accountId)}
              </p>
            </div>
            <span className={`shrink-0 font-semibold tabular ${e.type === "income" ? "text-emerald-600" : "text-rose-600"}`}>
              {e.type === "income" ? "+" : "−"}
              {inr(e.amount)}
            </span>
          </div>
        )}
        onRowClick={(e) => e.source === "manual" && onEdit(e)}
        empty={<EmptyState icon={<Wallet className="size-5" />} title="No entries" description="Add income or expenses, or record receipts with a deposit account." />}
      />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={remove}
        loading={busy}
        tone="danger"
        title="Delete this entry?"
        description={deleting ? `${deleting.category} · ${inr(deleting.amount)} on ${fmtDate(deleting.date)}. It is recorded in the activity log.` : undefined}
        confirmLabel="Delete"
      />
    </>
  );
}

function EntryModal({ entry, type, open, onClose }: { entry: Entry | null; type?: "income" | "expense"; open: boolean; onClose: () => void }) {
  const refresh = useFinRefresh();
  const accounts = useAccounts();
  const active = (accounts.data ?? []).filter((a) => a.active || a.id === entry?.accountId);
  const [f, setF] = useState({ type: "expense" as "income" | "expense", date: todayIso(), amount: "", accountId: "", projectId: "", category: "", description: "", reference: "" });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setF(
      entry
        ? { ...entry, amount: String(entry.amount), reference: entry.reference ?? "" }
        : { type: type ?? "expense", date: todayIso(), amount: "", accountId: active.length === 1 ? active[0].id : "", projectId: "", category: "", description: "", reference: "" },
    );
  }, [open, entry, type]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const cats = f.type === "income" ? INCOME_CATS : EXPENSE_CATS;

  const save = async () => {
    setBusy(true);
    try {
      await saveEntry(entry?.id ?? null, { ...f, amount: Number(f.amount) });
      toast.success(entry ? "Entry updated" : f.type === "income" ? "Income added" : "Expense added");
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
      title={entry ? "Edit entry" : f.type === "income" ? "Add income" : "Add expense"}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!f.accountId || !f.category.trim() || !(Number(f.amount) > 0)} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      {accounts.data && active.length === 0 ? (
        <p className="text-sm text-muted">Add a bank or cash account first (Accounts → Bank & cash).</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Segmented
            className="sm:col-span-2"
            value={f.type}
            onChange={(v) => setF((x) => ({ ...x, type: v, category: "" }))}
            options={[
              { value: "income", label: "Income" },
              { value: "expense", label: "Expense" },
            ]}
          />
          <Field label="Amount (₹) *">
            <Input type="number" min="0" step="0.01" value={f.amount} onChange={(e) => set("amount", e.target.value)} autoFocus />
          </Field>
          <Field label="Date *">
            <Input type="date" value={f.date} onChange={(e) => set("date", e.target.value)} />
          </Field>
          <Field label="Category *">
            <Input list="fin-cats" value={f.category} placeholder="Pick or type" onChange={(e) => set("category", e.target.value)} />
            <datalist id="fin-cats">
              {cats.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          <Field label={f.type === "income" ? "Received in *" : "Paid from *"}>
            <Select className="w-full" value={f.accountId} onChange={(e) => set("accountId", e.target.value)}>
              <option value="">Select account…</option>
              {active.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Project">
            <ProjectSelect className="w-full" value={f.projectId} onChange={(v) => set("projectId", v)} />
          </Field>
          <Field label="Reference" hint="bill no. / UTR">
            <Input value={f.reference} onChange={(e) => set("reference", e.target.value)} />
          </Field>
          <Field label="Details" className="sm:col-span-2">
            <Textarea className="min-h-16" value={f.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
        </div>
      )}
    </Modal>
  );
}

// ── Bank & cash ──────────────────────────────────────────────────────

const TYPE_LABEL: Record<Account["type"], string> = { bank: "Bank", cash: "Cash", upi: "UPI / wallet", other: "Other" };

function AccountList({ onEdit }: { onEdit: (a: Account) => void }) {
  const list = useAccounts();
  if (list.error) return <ErrorState error={list.error} onRetry={() => list.refetch()} />;
  if (list.isLoading) return <Skeleton className="h-40 rounded-2xl" />;
  if (!list.data?.length)
    return (
      <Card>
        <EmptyState icon={<Landmark className="size-5" />} title="No accounts yet" description="Add your bank accounts and cash so receipts and expenses have somewhere to go." />
      </Card>
    );
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {list.data.map((a) => (
        <button key={a.id} type="button" onClick={() => onEdit(a)} className="text-left">
          <Card className={`p-4 transition hover:border-accent/40 ${a.active ? "" : "opacity-60"}`}>
            <div className="flex items-center justify-between gap-2">
              <p className="truncate font-semibold">{a.name}</p>
              <Badge>{TYPE_LABEL[a.type]}</Badge>
            </div>
            {a.number && <p className="mt-0.5 font-mono text-[11px] text-muted">{a.number}</p>}
            <p className={`mt-3 text-xl font-semibold tabular ${a.balance < 0 ? "text-rose-600" : ""}`}>{inr(a.balance)}</p>
            <p className="text-[11px] text-muted">
              Opening {inr(a.opening)}
              {a.openingDate && ` on ${fmtDate(a.openingDate)}`}
            </p>
          </Card>
        </button>
      ))}
    </div>
  );
}

function AccountModal({ account, open, onClose }: { account: Account | null; open: boolean; onClose: () => void }) {
  const refresh = useFinRefresh();
  const [f, setF] = useState({ name: "", type: "bank" as Account["type"], number: "", opening: "0", openingDate: todayIso(), active: true });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setF(account ? { ...account, opening: String(account.opening), openingDate: account.openingDate ?? "" } : { name: "", type: "bank", number: "", opening: "0", openingDate: todayIso(), active: true });
  }, [open, account]);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  const save = async () => {
    setBusy(true);
    try {
      await saveAccount(account?.id ?? null, { ...f, opening: Number(f.opening) });
      toast.success(account ? "Account updated" : "Account added");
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
      title={account ? "Edit account" : "New bank / cash account"}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!f.name.trim()} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name *" className="sm:col-span-2">
          <Input value={f.name} placeholder="e.g. HDFC Current A/c" onChange={(e) => set("name", e.target.value)} autoFocus />
        </Field>
        <Field label="Type">
          <Select className="w-full" value={f.type} onChange={(e) => set("type", e.target.value as Account["type"])}>
            {Object.entries(TYPE_LABEL).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Account no. (last digits)">
          <Input value={f.number} onChange={(e) => set("number", e.target.value)} />
        </Field>
        <Field label="Opening balance (₹)">
          <Input type="number" step="0.01" value={f.opening} onChange={(e) => set("opening", e.target.value)} />
        </Field>
        <Field label="As on">
          <Input type="date" value={f.openingDate} onChange={(e) => set("openingDate", e.target.value)} />
        </Field>
        {account && (
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <Toggle size="sm" checked={f.active} onChange={(v) => set("active", v)} /> Active (shown when recording entries)
          </label>
        )}
      </div>
    </Modal>
  );
}
