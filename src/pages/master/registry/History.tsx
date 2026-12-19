import { ExternalLink } from "lucide-react";
import { useState } from "react";

import { PROVIDER_LABEL, shortDate, useRegHistory, useRegProjects, type Activity } from "@/api/registry";
import { ProjectLogo } from "@/components/ProjectMark";
import { DataTable, ErrorState, PageHeader, type Column } from "@/components/ui/data";
import { FilterField, FilterMenu } from "@/components/ui/FilterMenu";
import { Badge, Input, Select } from "@/components/ui/primitives";

const TYPES = ["commit", "pullRequest", "actionsRun", "deploy", "storeRelease", "mapping", "integration", "sync", "error"];

/** Titles written with an internal project id ("… linked to k3x9a2") show the project's name instead. */
const readableTitle = (a: Activity, names: Map<string, string>) =>
  a.projectId && names.get(a.projectId) ? a.title.split(a.projectId).join(names.get(a.projectId)!) : a.title;

/** PR-21 —sagla itihas (provider ani system), filters sobat. */
export function RegistryHistory() {
  const [f, setF] = useState<Record<string, string>>({});
  const set = (k: string) => (e: { target: { value: string } }) =>
    setF((x) => {
      const n = { ...x, [k]: e.target.value };
      if (!e.target.value) delete n[k];
      return n;
    });
  const { data, isLoading, error, refetch } = useRegHistory(f);
  const projects = useRegProjects();
  const names = new Map((projects.data?.projects ?? []).map((p) => [p.id, p.name]));
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  const cols: Column<Activity>[] = [
    { key: "at", header: "When", cell: (a) => <span className="text-xs whitespace-nowrap">{shortDate(a.at)}</span> },
    { key: "type", header: "Type", cell: (a) => <Badge tone={a.source === "system" ? "violet" : a.type === "error" ? "red" : "neutral"}>{a.type}</Badge> },
    {
      key: "title",
      header: "What",
      cell: (a) => (
        <span className="inline-flex items-center gap-1.5">
          {readableTitle(a, names)}
          {a.url && (
            <a href={a.url} target="_blank" rel="noreferrer" className="text-muted hover:text-text" onClick={(e) => e.stopPropagation()}>
              <ExternalLink className="size-3.5" />
            </a>
          )}
        </span>
      ),
    },
    { key: "project", header: "Project", hideSm: true, cell: (a) => <span className="inline-flex items-center gap-1.5 text-xs">{a.projectId ? <><ProjectLogo projectId={a.projectId} name={names.get(a.projectId)} size="xs" />{names.get(a.projectId) ?? a.projectId}</> : "—"}</span> },
    { key: "actor", header: "By", hideMd: true, cell: (a) => <span className="text-xs">{a.actor}</span> },
    { key: "source", header: "Source", hideMd: true, cell: (a) => <span className="text-xs text-muted">{a.source === "system" ? "System" : (PROVIDER_LABEL[a.provider ?? ""] ?? "Provider")}</span> },
  ];
  return (
    <>
      <PageHeader title="History" description="Commits, CI runs, deployments, store releases, mapping and integration changes — newest first." />
      <div className="mb-3 flex items-center gap-2">
        <Input placeholder="Search actor" value={f.actor ?? ""} onChange={set("actor")} className="md:w-60" />
        <FilterMenu active={Object.keys(f).filter((k) => k !== "actor").length} onReset={() => setF((x): Record<string, string> => (x.actor ? { actor: x.actor } : {}))}>
          <FilterField label="Project">
            <Select value={f.projectId ?? ""} onChange={set("projectId")}>
              <option value="">All projects</option>
              {projects.data?.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </FilterField>
          <FilterField label="Type">
            <Select value={f.type ?? ""} onChange={set("type")}>
              <option value="">All types</option>
              {TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </Select>
          </FilterField>
          <FilterField label="Provider">
            <Select value={f.provider ?? ""} onChange={set("provider")}>
              <option value="">All providers</option>
              {["gcp", "github", "play", "asc"].map((p) => (
                <option key={p} value={p}>
                  {PROVIDER_LABEL[p]}
                </option>
              ))}
            </Select>
          </FilterField>
          <FilterField label="Source">
            <Select value={f.source ?? ""} onChange={set("source")}>
              <option value="">Any source</option>
              <option value="provider">Provider</option>
              <option value="system">System</option>
            </Select>
          </FilterField>
          <FilterField label="Dates">
            <div className="flex items-center gap-1.5">
              <Input type="date" className="min-w-0 flex-1" value={f.from ?? ""} onChange={set("from")} aria-label="From" />
              <span className="text-xs text-muted">–</span>
              <Input type="date" className="min-w-0 flex-1" value={f.to ?? ""} onChange={set("to")} aria-label="To" />
            </div>
          </FilterField>
        </FilterMenu>
      </div>
      <DataTable
        columns={cols}
        rows={data?.rows ?? []}
        rowKey={(a) => a.id}
        loading={isLoading}
        empty="No activity for these filters"
        card={(a) => (
          <div>
            <p className="text-sm">{a.title}</p>
            <p className="mt-0.5 text-xs text-muted">
              {shortDate(a.at)} · {a.type} · {a.actor}
            </p>
          </div>
        )}
        footer={data?.more ? <p className="px-4 py-2 text-xs text-muted">Showing the latest matches — narrow the dates to see older activity.</p> : undefined}
      />
    </>
  );
}
