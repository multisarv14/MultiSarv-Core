import { AlertTriangle, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { useRegProjects, type ProjectRow } from "@/api/registry";
import { ProjectLogo } from "@/components/ProjectMark";
import { DataTable, ErrorState, PageHeader, type Column } from "@/components/ui/data";
import { FilterField, FilterMenu } from "@/components/ui/FilterMenu";
import { Badge, Input, Select } from "@/components/ui/primitives";

import { ago, DataBadge, Platforms, useFirebaseProjectId } from "./shared";

/** PR-18 — sagle Core projects, pratyek column sobat tyacha data status. Row → 360° view. */
export function RegistryProjects() {
  const { data, isLoading, error, refetch } = useRegProjects();
  const nav = useNavigate();
  const fbId = useFirebaseProjectId();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data?.projects ?? []).filter(
      (p) =>
        (!s || p.name.toLowerCase().includes(s) || p.id.includes(s) || (fbId(p.id, p.firebaseProjectId) ?? "").includes(s)) &&
        (filter === "all" ||
          (filter === "warnings" && p.warnings.length > 0) ||
          (filter === "unmapped" && !p.counts.cloud && !p.counts.repos) ||
          (filter === "live" && (p.play?.live || p.appStore?.stage === "Live"))),
    );
  }, [data, q, filter]);
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;

  const cols: Column<ProjectRow>[] = [
    {
      key: "name",
      header: "Project",
      sticky: true,
      cell: (p) => (
        <div className="min-w-40">
          <p className="flex items-center gap-1.5 font-medium">
            <ProjectLogo projectId={p.id} name={p.name} size="sm" />
            {p.name}
            {p.warnings.length > 0 && (
              <span title={p.warnings.join("\n")} className="text-amber-500">
                <AlertTriangle className="size-3.5" />
              </span>
            )}
          </p>
          <p className="text-[11px] text-muted">{fbId(p.id, p.firebaseProjectId) ?? "No Firebase project linked"}</p>
        </div>
      ),
    },
    { key: "platforms", header: "Platforms", cell: (p) => (p.counts.apps ? <Platforms p={p.platforms} /> : <DataBadge status={p.appsStatus ?? "notAvailable"} detail="No apps mapped" compact />) },
    {
      key: "commit",
      header: "Last commit",
      cell: (p) =>
        p.lastCommit?.date ? (
          <span title={`${p.lastCommit.repo}: ${p.lastCommit.message ?? ""}`} className="text-xs">
            {ago(p.lastCommit.date)} <span className="text-muted">· {p.lastCommit.author}</span>
          </span>
        ) : (
          <DataBadge status={p.counts.repos ? p.lastCommit?.status ?? "notAvailable" : "notAvailable"} detail={p.counts.repos ? "No commit data" : "No repo mapped"} compact />
        ),
    },
    {
      key: "deploy",
      header: "Last deploy",
      hideSm: true,
      cell: (p) =>
        p.lastDeploy?.time ? (
          <span title={`${p.lastDeploy.site} · ${p.lastDeploy.type ?? ""}`} className="text-xs">
            {ago(p.lastDeploy.time)}
          </span>
        ) : (
          <DataBadge status="notAvailable" detail={p.counts.sites ? "No hosting release" : "No hosting site mapped"} compact />
        ),
    },
    {
      key: "stores",
      header: "Stores",
      hideMd: true,
      cell: (p) => (
        <span className="flex flex-wrap gap-1">
          {p.play ? <Badge tone={p.play.live ? "green" : "neutral"}>Play {p.play.live ? (p.play.version ?? "live") : "not live"}</Badge> : null}
          {p.appStore ? <Badge tone={p.appStore.stage === "Live" ? "green" : "blue"}>iOS {p.appStore.stage ?? "—"}</Badge> : null}
          {!p.play && !p.appStore && <span className="text-xs text-muted">—</span>}
        </span>
      ),
    },
    { key: "db", header: "Database", hideMd: true, cell: (p) => <span className="text-xs">{p.databases.length ? [...new Set(p.databases.map((d) => d.kind))].join(", ") : "—"}</span> },
    { key: "sync", header: "Sync", cell: (p) => <DataBadge status={p.syncStatus ?? "notAvailable"} at={p.lastSync} detail={p.syncStatus ? null : "Nothing mapped yet"} /> },
  ];

  return (
    <>
      <PageHeader title="All Projects" description="Every Core project with the cloud, code and store resources mapped to it. Hover a badge for when it was last read." />
      <div className="mb-3 flex items-center gap-2">
        <Input icon={<Search className="size-4" />} placeholder="Search name or Firebase ID" value={q} onChange={(e) => setQ(e.target.value)} className="sm:max-w-72" />
        <FilterMenu active={filter !== "all" ? 1 : 0} onReset={() => setFilter("all")}>
          <FilterField label="Show">
            <Select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="all">All projects</option>
              <option value="warnings">With naming warnings</option>
              <option value="unmapped">Nothing mapped</option>
              <option value="live">Live in a store</option>
            </Select>
          </FilterField>
        </FilterMenu>
      </div>
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(p) => p.id}
        loading={isLoading}
        onRowClick={(p) => nav(`/registry/projects/${p.id}`)}
        empty="No projects match"
        card={(p) => (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 font-medium">
                <ProjectLogo projectId={p.id} name={p.name} size="sm" />
                {p.name}
              </p>
              <DataBadge status={p.syncStatus ?? "notAvailable"} at={p.lastSync} compact />
            </div>
            <div className="flex items-center gap-3 text-xs text-muted">
              <Platforms p={p.platforms} />
              <span>Commit {ago(p.lastCommit?.date)}</span>
              <span>Deploy {ago(p.lastDeploy?.time)}</span>
            </div>
            {p.warnings.length > 0 && <p className="text-xs text-amber-600">{p.warnings[0]}</p>}
          </div>
        )}
      />
    </>
  );
}
