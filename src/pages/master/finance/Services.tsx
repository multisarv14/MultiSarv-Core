/**
 * DEV-000269: Finance → Services — MultiSarv's own services (name, SAC, default rate, unit). Not tied to a
 * project: e.g. publishing a client's app on the MultiSarv Play Store account. Quotation / Proforma / Invoice
 * items pick from this list ("Add from services"); name, SAC and rate fill in and stay editable.
 */
import { BriefcaseBusiness, Plus, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { finError, inr, saveService, SERVICE_UNIT, useFinRefresh, useServices, type Service, type ServiceUnit } from "@/api/fin";
import { ErrorState, PageHeader } from "@/components/ui/data";
import { Modal } from "@/components/ui/overlay";
import { Badge, Button, Card, EmptyState, Input, Select, Skeleton, Textarea, Toggle } from "@/components/ui/primitives";

import { Field } from "./shared";

const GROUPS = ["Development", "Design", "App stores", "Hosting & cloud", "Domain & email", "Support", "SaaS", "Marketing", "Consulting", "Other"];

export function Services() {
  const list = useServices();
  const [edit, setEdit] = useState<Service | "new" | null>(null);
  const [search, setSearch] = useState("");
  const [showOff, setShowOff] = useState(false);

  const groups = useMemo(() => {
    const s = search.trim().toLowerCase();
    const rows = (list.data ?? []).filter((x) => (showOff || x.active) && (!s || `${x.name} ${x.group} ${x.sac} ${x.description}`.toLowerCase().includes(s)));
    const map = new Map<string, Service[]>();
    for (const r of rows) map.set(r.group || "Other", [...(map.get(r.group || "Other") ?? []), r]);
    return [...map.entries()];
  }, [list.data, search, showOff]);
  const off = (list.data ?? []).filter((x) => !x.active).length;
  const noPrice = (list.data ?? []).filter((x) => x.active && !x.rate).length;

  return (
    <>
      <PageHeader
        title="Services"
        description="Your own list of services with SAC and default price. Pick them into a quotation, proforma or invoice; a project is not needed."
        actions={
          <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setEdit("new")}>
            New service
          </Button>
        }
      />
      {list.error ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : list.isLoading ? (
        <Skeleton className="h-60 rounded-2xl" />
      ) : (
        <div className="space-y-4">
          {noPrice > 0 && (
            <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
              {noPrice} {noPrice === 1 ? "service has" : "services have"} no price yet (₹0). Open one to set its price. SAC codes are a starting point: confirm
              them with your CA.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-0 flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
              <Input className="pl-9" value={search} placeholder="Search service, group, SAC" onChange={(e) => setSearch(e.target.value)} />
            </div>
            {off > 0 && (
              <label className="flex items-center gap-2 text-sm">
                <Toggle size="sm" checked={showOff} onChange={setShowOff} /> Show turned off ({off})
              </label>
            )}
          </div>
          {!groups.length ? (
            <Card>
              <EmptyState
                icon={<BriefcaseBusiness className="size-5" />}
                title="No services"
                description="Add the services you bill for, like app publishing or hosting."
              />
            </Card>
          ) : (
            groups.map(([group, rows]) => (
              <div key={group}>
                <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-muted uppercase">{group}</p>
                <Card className="divide-y divide-border p-0">
                  {rows.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setEdit(s)}
                      className={`flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-surface-2 ${s.active ? "" : "opacity-60"}`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{s.name}</p>
                        <p className="truncate text-[11px] text-muted">
                          {SERVICE_UNIT[s.unit]}
                          {s.sac && ` · SAC ${s.sac}`}
                          {s.description && ` · ${s.description}`}
                        </p>
                      </div>
                      {!s.active && <Badge>Off</Badge>}
                      <p className={`shrink-0 text-sm font-semibold tabular ${s.rate ? "" : "text-muted"}`}>{s.rate ? inr(s.rate) : "No price"}</p>
                    </button>
                  ))}
                </Card>
              </div>
            ))
          )}
        </div>
      )}
      <ServiceModal service={edit === "new" ? null : edit} open={!!edit} onClose={() => setEdit(null)} />
    </>
  );
}

const EMPTY = {
  name: "",
  group: "Development",
  description: "",
  sac: "998314",
  rate: "0",
  unit: "one-time" as ServiceUnit,
  active: true,
};

function ServiceModal({ service, open, onClose }: { service: Service | null; open: boolean; onClose: () => void }) {
  const refresh = useFinRefresh();
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setF(service ? { ...service, rate: String(service.rate) } : EMPTY);
  }, [open, service]);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const groups = GROUPS.includes(f.group) ? GROUPS : [f.group, ...GROUPS];

  const save = async () => {
    setBusy(true);
    try {
      await saveService(service?.id ?? null, { ...f, rate: Number(f.rate) });
      toast.success(service ? "Service updated" : "Service added");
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
      title={service ? "Edit service" : "New service"}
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
        <Field label="Service name *" className="sm:col-span-2">
          <Input value={f.name} placeholder="e.g. App publishing on MultiSarv Play Store account" onChange={(e) => set("name", e.target.value)} autoFocus />
        </Field>
        <Field label="Group">
          <Select className="w-full" value={f.group} onChange={(e) => set("group", e.target.value)}>
            {groups.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Billed">
          <Select className="w-full" value={f.unit} onChange={(e) => set("unit", e.target.value as ServiceUnit)}>
            {Object.entries(SERVICE_UNIT).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="SAC / HSN" hint="4 to 8 digits">
          <Input value={f.sac} inputMode="numeric" onChange={(e) => set("sac", e.target.value.trim())} />
        </Field>
        <Field label="Default price (₹)" hint="Before GST; editable on each bill">
          <Input type="number" min="0" step="0.01" value={f.rate} onChange={(e) => set("rate", e.target.value)} />
        </Field>
        <Field label="Note (only for you)" className="sm:col-span-2">
          <Textarea className="min-h-14" value={f.description} onChange={(e) => set("description", e.target.value)} />
        </Field>
        {service && (
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <Toggle size="sm" checked={f.active} onChange={(v) => set("active", v)} /> On (shown when adding items to a bill)
          </label>
        )}
      </div>
    </Modal>
  );
}

export default Services;
