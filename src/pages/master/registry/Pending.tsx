import { AlertTriangle, Check, EyeOff, Link2, Search, Undo2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import { mapResource, PROVIDER_LABEL, TYPE_LABEL, useRegRefresh, useRegResources, type Resource, type ResourceType } from "@/api/registry";
import { ProjectLogo } from "@/components/ProjectMark";
import { DataTable, ErrorState, PageHeader, type Column } from "@/components/ui/data";
import { FilterField, FilterMenu } from "@/components/ui/FilterMenu";
import { Modal } from "@/components/ui/overlay";
import { Badge, Button, Card, EmptyState, Input, Segmented, Select } from "@/components/ui/primitives";
import { isSuper, useAdmin } from "@/context/session";
import { errorMessage } from "@/lib/firebase";

import { DataBadge } from "./shared";

type Tab = "pending" | "mismatch";
const MAP_TONE = { mapped: "green", suggested: "blue", pending: "amber", ignored: "neutral" } as const;

/** PR-16 / PR-17 — na-jodlele resources (link / accept / ignore) ani naming mismatches. */
export function RegistryPending() {
  const { data, isLoading, error, refetch } = useRegResources();
  const refresh = useRegRefresh();
  const admin = useAdmin();
  const canEdit = isSuper(admin);
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "pending";
  const type = params.get("type") ?? "";
  const status = params.get("status") ?? "open";
  const set = (k: string, v: string) => {
    const n = new URLSearchParams(params);
    if (v) n.set(k, v);
    else n.delete(k);
    setParams(n, { replace: true });
  };
  const [q, setQ] = useState("");
  const [linking, setLinking] = useState<Resource | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const names = useMemo(() => new Map((data?.projects ?? []).map((p) => [p.id, p.name])), [data]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data?.resources ?? [])
      .filter((r) => r.provider !== "rdap")
      .filter((r) => !type || r.type === type)
      .filter((r) => (status === "all" ? true : status === "open" ? r.mapping.status === "pending" || r.mapping.status === "suggested" : r.mapping.status === status))
      .filter((r) => !s || r.name.toLowerCase().includes(s) || r.externalId.toLowerCase().includes(s))
      .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
  }, [data, q, type, status]);

  const act = async (r: Resource, action: "link" | "accept" | "ignore" | "unlink", projectId?: string) => {
    setBusy(r.id);
    try {
      await mapResource(r.id, action, projectId);
      toast.success(action === "ignore" ? "Ignored" : action === "unlink" ? "Unlinked" : "Linked");
      setLinking(null);
      refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;

  const cols: Column<Resource>[] = [
    {
      key: "name",
      header: "Resource",
      cell: (r) => (
        <div className="min-w-44">
          <p className="font-medium">{r.name}</p>
          <p className="text-[11px] text-muted">
            {TYPE_LABEL[r.type]} · {PROVIDER_LABEL[r.provider] ?? r.provider}
            {r.parent ? ` · ${r.parent}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "map",
      header: "Mapping",
      cell: (r) => (
        <div className="space-y-0.5">
          <Badge tone={MAP_TONE[r.mapping.status]}>
            {r.mapping.status === "mapped" ? `→ ${names.get(r.mapping.projectId ?? "") ?? r.mapping.projectId}` : r.mapping.status === "suggested" ? `Suggested: ${names.get(r.mapping.suggested ?? "") ?? r.mapping.suggested}` : r.mapping.status}
          </Badge>
          {r.mapping.reason && <p className="text-[11px] text-muted">{r.mapping.reason}</p>}
        </div>
      ),
    },
    { key: "status", header: "Data", hideSm: true, cell: (r) => <DataBadge status={r.dataStatus} at={r.lastFetchedAt} detail={r.statusDetail} /> },
    {
      key: "act",
      header: "",
      cell: (r) =>
        canEdit && (
          <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
            {r.mapping.status === "suggested" && (
              <Button size="sm" variant="primary" icon={<Check className="size-3.5" />} loading={busy === r.id} onClick={() => act(r, "accept")}>
                Accept
              </Button>
            )}
            <Button size="sm" icon={<Link2 className="size-3.5" />} onClick={() => setLinking(r)}>
              {r.mapping.status === "mapped" ? "Change" : "Link"}
            </Button>
            {r.mapping.status === "mapped" || r.mapping.status === "ignored" ? (
              <Button size="sm" variant="ghost" icon={<Undo2 className="size-3.5" />} disabled={busy === r.id} onClick={() => act(r, "unlink")} title="Back to automatic mapping" />
            ) : (
              <Button size="sm" variant="ghost" icon={<EyeOff className="size-3.5" />} disabled={busy === r.id} onClick={() => act(r, "ignore")} title="Ignore (not part of any project)" />
            )}
          </div>
        ),
    },
  ];

  return (
    <>
      <PageHeader title="Pending Mappings" description="Cloud projects, apps, repos and domains that are not tied to a Core project yet. Admin links are never changed by automatic mapping." />
      <Segmented
        className="mb-3"
        value={tab}
        onChange={(t) => set("tab", t === "pending" ? "" : t)}
        options={[
          { value: "pending", label: "Resources", count: (data?.resources ?? []).filter((r) => r.provider !== "rdap" && (r.mapping.status === "pending" || r.mapping.status === "suggested")).length },
          { value: "mismatch", label: "Naming mismatches", count: data?.mismatches.length },
        ]}
      />
      {tab === "pending" ? (
        <>
          <div className="mb-3 flex items-center gap-2">
            <Input icon={<Search className="size-4" />} placeholder="Search name or ID" value={q} onChange={(e) => setQ(e.target.value)} className="sm:max-w-72" />
            <FilterMenu
              active={(type ? 1 : 0) + (status !== "open" ? 1 : 0)}
              onReset={() => {
                const n = new URLSearchParams(params);
                n.delete("type");
                n.delete("status");
                setParams(n, { replace: true });
              }}
            >
              <FilterField label="Type">
                <Select value={type} onChange={(e) => set("type", e.target.value)}>
                  <option value="">All types</option>
                  {(Object.keys(TYPE_LABEL) as ResourceType[]).map((t) => (
                    <option key={t} value={t}>
                      {TYPE_LABEL[t]}
                    </option>
                  ))}
                </Select>
              </FilterField>
              <FilterField label="Status">
                <Select value={status} onChange={(e) => set("status", e.target.value === "open" ? "" : e.target.value)}>
                  <option value="open">Pending + suggested</option>
                  <option value="suggested">Suggested</option>
                  <option value="mapped">Mapped</option>
                  <option value="ignored">Ignored</option>
                  <option value="all">All</option>
                </Select>
              </FilterField>
            </FilterMenu>
          </div>
          <DataTable columns={cols} rows={rows} rowKey={(r) => r.id} loading={isLoading} empty={<EmptyState title="Nothing pending" description="Every resource found is mapped or ignored." />} />
        </>
      ) : (
        <Card>
          {data?.mismatches.length ? (
            <ul className="divide-y divide-border">
              {data.mismatches.map((m) => (
                <li key={m.projectId} className="px-5 py-3">
                  <p className="flex items-center gap-1.5 font-medium">
                    <ProjectLogo projectId={m.projectId} name={m.name} size="xs" />
                    {m.name}
                  </p>
                  {m.issues.map((i) => (
                    <p key={i} className="mt-1 flex items-start gap-2 text-sm text-amber-700 dark:text-amber-400">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {i}
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title={isLoading ? "Loading…" : "No naming mismatches"} />
          )}
        </Card>
      )}
      <LinkModal resource={linking} projects={data?.projects ?? []} busy={!!busy} onClose={() => setLinking(null)} onLink={(pid) => linking && act(linking, "link", pid)} />
    </>
  );
}

function LinkModal({ resource, projects, busy, onClose, onLink }: { resource: Resource | null; projects: { id: string; name: string }[]; busy: boolean; onClose: () => void; onLink: (id: string) => void }) {
  const [pid, setPid] = useState("");
  return (
    <Modal
      open={!!resource}
      onClose={onClose}
      title={`Link ${resource?.name ?? ""}`}
      description="Pick the Core project this resource belongs to. Apps and sites inside a cloud project follow it automatically."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!pid} loading={busy} onClick={() => onLink(pid)}>
            Link
          </Button>
        </>
      }
    >
      <Select value={pid} onChange={(e) => setPid(e.target.value)}>
        <option value="">Choose a project…</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </Select>
    </Modal>
  );
}
