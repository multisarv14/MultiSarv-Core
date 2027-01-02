import { Plus } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { finError, saveClient, STATES, useClients, useFinRefresh, invoiceState, type Client, type Invoice } from "@/api/fin";
import { ProjectLogo } from "@/components/ProjectMark";
import { Modal } from "@/components/ui/overlay";
import { Badge, Button, Input, Label, Select, Textarea, Toggle } from "@/components/ui/primitives";
import { useProjects } from "@/context/projects";

/** Form cha ek field: label + control (+ chhota hint). */
export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className ?? ""}`}>
      <Label hint={hint}>{label}</Label>
      {children}
    </label>
  );
}

export function InvoiceBadge({ invoice }: { invoice: Pick<Invoice, "status" | "overdue" | "kind"> }) {
  const s = invoiceState(invoice);
  return (
    <Badge tone={s.tone} dot>
      {s.label}
    </Badge>
  );
}

/** Project naav (core projects list madhun); nasel tar "General". */
export function useProjectName() {
  const projects = useProjects();
  return (id: string | null | undefined) => (id ? (projects.find((p) => p.id === id)?.name ?? id) : "General");
}

/** Project logo + name for tables / rows ("General" has no logo). */
export function ProjectLabel({ id }: { id: string | null | undefined }) {
  const name = useProjectName();
  if (!id) return <>{name(id)}</>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <ProjectLogo projectId={id} name={name(id)} size="xs" />
      {name(id)}
    </span>
  );
}

export function ProjectSelect({ value, onChange, className, allLabel }: { value: string; onChange: (v: string) => void; className?: string; allLabel?: string }) {
  const projects = useProjects();
  return (
    <Select className={className} value={value} onChange={(e) => onChange(e.target.value)} aria-label="Project">
      <option value="">{allLabel ?? "General (no project)"}</option>
      {projects.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </Select>
  );
}

/** Client dropdown + "New client" (lagech banavto ani nivadto). */
export function ClientSelect({ value, onChange, projectId }: { value: string; onChange: (c: Client | null) => void; projectId?: string }) {
  const { data: clients } = useClients();
  const [adding, setAdding] = useState(false);
  const list = (clients ?? []).filter((c) => c.active || c.id === value);
  return (
    <div className="flex gap-2">
      <Select className="min-w-0 flex-1" value={value} onChange={(e) => onChange(list.find((c) => c.id === e.target.value) ?? null)} aria-label="Client">
        <option value="">{clients ? "Select client…" : "Loading…"}</option>
        {list.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
            {c.gstin ? ` · ${c.gstin}` : ""}
          </option>
        ))}
      </Select>
      <Button type="button" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>
        New
      </Button>
      <ClientModal open={adding} client={null} defaultProject={projectId} onClose={() => setAdding(false)} onSaved={(c) => onChange(c)} />
    </div>
  );
}

const EMPTY: Omit<Client, "id"> = { name: "", projectId: "", gstin: "", stateCode: "", state: "", address: "", email: "", phone: "", contact: "", active: true };

export function ClientModal({
  open,
  client,
  defaultProject,
  onClose,
  onSaved,
}: {
  open: boolean;
  client: Client | null;
  defaultProject?: string;
  onClose: () => void;
  onSaved?: (c: Client) => void;
}) {
  const refresh = useFinRefresh();
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setF(client ? { ...EMPTY, ...client } : { ...EMPTY, projectId: defaultProject ?? "" });
  }, [open, client, defaultProject]);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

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
      title={client ? "Edit client" : "New client"}
      description="The billing party on invoices and receipts. GSTIN decides CGST + SGST or IGST."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!f.name.trim()} onClick={save}>
            Save client
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Client / company name *" className="sm:col-span-2">
          <Input value={f.name} onChange={(e) => set("name", e.target.value)} autoFocus />
        </Field>
        <Field label="Project">
          <ProjectSelect className="w-full" value={f.projectId} onChange={(v) => set("projectId", v)} />
        </Field>
        <Field label="GSTIN" hint="optional">
          <Input value={f.gstin} maxLength={15} placeholder="27ABCDE1234F1Z5" onChange={(e) => set("gstin", e.target.value.toUpperCase())} />
        </Field>
        <Field label="State (place of supply)" hint={gstState ? "from GSTIN" : undefined}>
          <Select className="w-full" value={gstState || f.stateCode} disabled={!!gstState} onChange={(e) => set("stateCode", e.target.value)}>
            <option value="">Not known</option>
            {STATES.map(([c, n]) => (
              <option key={c} value={c}>
                {c} · {n}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Contact person">
          <Input value={f.contact} onChange={(e) => set("contact", e.target.value)} />
        </Field>
        <Field label="Email" hint="invoices are sent here">
          <Input type="email" value={f.email} onChange={(e) => set("email", e.target.value)} />
        </Field>
        <Field label="Phone">
          <Input value={f.phone} onChange={(e) => set("phone", e.target.value)} />
        </Field>
        <Field label="Billing address" className="sm:col-span-2">
          <Textarea className="min-h-20" value={f.address} onChange={(e) => set("address", e.target.value)} />
        </Field>
        {client && (
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <Toggle size="sm" checked={f.active} onChange={(v) => set("active", v)} /> Active (shown in client lists)
          </label>
        )}
      </div>
    </Modal>
  );
}

/** Chhota saransh card (label + motha akda). */
export function Figure({ label, value, tone }: { label: string; value: string; tone?: "green" | "red" | "amber" }) {
  const color = tone === "green" ? "text-emerald-600 dark:text-emerald-400" : tone === "red" ? "text-rose-600 dark:text-rose-400" : tone === "amber" ? "text-amber-600 dark:text-amber-400" : "";
  return (
    <div className="min-w-0">
      <p className="truncate text-[11px] font-medium tracking-wide text-muted uppercase">{label}</p>
      <p className={`mt-0.5 truncate text-lg font-semibold tabular ${color}`}>{value}</p>
    </div>
  );
}
