import { ArrowDown, ArrowUp, ArrowUpDown, Download, ExternalLink, Search, Wrench } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { shortDate, useIntegrations, useRegProjects, useRegResources, type DataStatus, type ProjectRow, type Resource, type ResourceType } from "@/api/registry";
import { ProjectLogo } from "@/components/ProjectMark";
import { DataTable, ErrorState, PageHeader, type Column } from "@/components/ui/data";
import { FilterField, FilterMenu } from "@/components/ui/FilterMenu";
import { Badge, Button, Card, EmptyState, Input, Segmented, Select } from "@/components/ui/primitives";
import { cn, downloadCsv } from "@/lib/utils";

import { ago } from "./shared";

/**
 * Registry Report — provider-wise grids. Fakt registry ne aadhich saathavlela data vachto
 * (regResources + regProjects); navin provider call / mapping badal nahi.
 */

type Tab = "overview" | "gcp" | "github" | "play" | "asc";
type Cell = string | number | null;
type MapState = "mapped" | "pending" | "ignored";

interface GridRow {
  id: string;
  projectId: string | null;
  projectName: string;
  /** Overview madhe sagle "mapped". */
  mapping: MapState;
  /** Je cells rikame / chukiche aahet (cell key). */
  missing: string[];
  /** Pending Mappings var jauchi link (nasel tar fix nahi). */
  fix: string | null;
  /** Provider (Overview filter: "missing provider"). */
  missingProviders?: string[];
  cells: Record<string, Cell>;
  /** Cell la khas rendering (links, multi-line). */
  nodes?: Record<string, ReactNode>;
}

interface Col {
  key: string;
  header: string;
  kind?: "text" | "num" | "date";
  hideSm?: boolean;
  sticky?: boolean;
}

interface Grid {
  cols: Col[];
  rows: GridRow[];
  /** Provider data kevha shevti sync zala. */
  syncedAt: string | null;
  note?: string;
}

const TAB_LABEL: Record<Tab, string> = { overview: "Overview", gcp: "Google Cloud & Firebase", github: "GitHub", play: "Google Play", asc: "App Store Connect" };
const PROVIDER_OF: Record<string, string> = { gcp: "Google Cloud & Firebase", github: "GitHub", play: "Google Play", asc: "App Store Connect" };

const mapOf = (r: Resource): MapState => (r.mapping.status === "mapped" ? "mapped" : r.mapping.status === "ignored" ? "ignored" : "pending");
const fixLink = (r: Resource) => (mapOf(r) === "pending" ? `/registry/pending?type=${r.type}` : null);
const latest = (xs: (string | null | undefined)[]) => xs.filter(Boolean).sort().pop() ?? null;
const meta = <T,>(r: Resource, k: string) => r.metadata[k] as T | undefined;
const text = (xs: (string | null | undefined)[]) => xs.filter(Boolean).join("; ");
const lines = (xs: ReactNode[]) => (xs.length ? <div className="space-y-0.5 text-xs">{xs.map((x, i) => <p key={i}>{x}</p>)}</div> : null);

export function RegistryReport() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) in TAB_LABEL ? (params.get("tab") as Tab) : "overview";
  const res = useRegResources();
  const prj = useRegProjects();
  const ints = useIntegrations();
  const error = res.error ?? prj.error;
  const loading = res.isLoading || prj.isLoading;
  const resources = useMemo(() => res.data?.resources ?? [], [res.data]);
  const projects = useMemo(() => res.data?.projects ?? [], [res.data]);

  const grid = useMemo<Grid>(() => buildGrid(tab, resources, prj.data?.projects ?? [], res.data?.mismatches ?? []), [tab, resources, prj.data, res.data]);
  const ascConnected = (res.data?.integrations ?? {}).asc === "connected";

  if (error) return <ErrorState error={error} onRetry={() => { void res.refetch(); void prj.refetch(); }} />;

  return (
    <>
      <PageHeader title="Registry Report" description="What each provider has returned, what is mapped to a Core project and what is missing. Read-only — it only shows data the registry already stored." />
      <Segmented
        className="mb-3"
        value={tab}
        onChange={(t) => {
          const n = new URLSearchParams();
          if (t !== "overview") n.set("tab", t);
          setParams(n, { replace: true });
        }}
        options={(Object.keys(TAB_LABEL) as Tab[]).map((t) => ({ value: t, label: TAB_LABEL[t] }))}
      />
      {tab === "asc" && !ascConnected ? (
        <Card>
          <EmptyState title="Not connected" description="App Store Connect is not connected yet. Once it is connected under Integrations, its apps will show here." />
        </Card>
      ) : (
        // key = tab → filters / sort reset hotat.
        <GridView key={tab} tab={tab} grid={grid} projects={projects} loading={loading} syncStatus={ints.data?.find((i) => i.provider === tab)?.status} />
      )}
    </>
  );
}

// ── Grid builders ────────────────────────────────────────────────────

function buildGrid(tab: Tab, all: Resource[], projectRows: ProjectRow[], mismatches: { projectId: string; issues: string[] }[]): Grid {
  const names = new Map(projectRows.map((p) => [p.id, p.name]));
  const base = (r: Resource) => ({ id: r.id, projectId: r.mapping.projectId, projectName: r.mapping.projectId ? (names.get(r.mapping.projectId) ?? r.mapping.projectId) : "—", mapping: mapOf(r), fix: fixLink(r) });
  const of = (t: ResourceType) => all.filter((r) => r.type === t);

  if (tab === "gcp") {
    const cloud = of("gcpProject");
    return {
      syncedAt: latest(cloud.map((r) => r.lastFetchedAt)),
      cols: [
        { key: "project", header: "Core project", sticky: true },
        { key: "name", header: "Cloud project" },
        { key: "id", header: "Project ID", hideSm: true },
        { key: "billing", header: "Billing" },
        { key: "functions", header: "Functions", kind: "num" },
        { key: "apps", header: "Apps", hideSm: true },
        { key: "sites", header: "Hosting sites / URLs", hideSm: true },
        { key: "dbs", header: "Databases", hideSm: true },
        { key: "domains", header: "Domains", hideSm: true },
      ],
      rows: cloud.map((r) => {
        const pid = meta<string>(r, "projectId") ?? "";
        const kids = all.filter((k) => k.parent === pid);
        const apps = kids.filter((k) => k.type === "firebaseApp");
        const sites = kids.filter((k) => k.type === "hostingSite");
        const dbs = kids.filter((k) => k.type === "database");
        const doms = kids.filter((k) => k.type === "domain");
        const billing = meta<boolean | null>(r, "billingEnabled");
        const fns = meta<unknown[] | null>(r, "functions");
        const count = (p: string) => apps.filter((a) => a.metadata.platform === p).length;
        const appsTxt = `Web ${count("web")} · Android ${count("android")} · iOS ${count("ios")}`;
        const siteTxt = text(sites.map((s) => `${s.name}${meta<string>(s, "defaultUrl") ? ` (${meta<string>(s, "defaultUrl")})` : ""}`));
        const dbTxt = text(dbs.map((d) => `${meta<string>(d, "kind")}${meta<string>(d, "location") ? ` · ${meta<string>(d, "location")}` : ""}`));
        const missing = [billing == null && "billing", fns == null && "functions"].filter(Boolean) as string[];
        return {
          ...base(r),
          missing,
          missingProviders: [],
          cells: { project: base(r).projectName, name: r.name, id: pid, billing: billing == null ? null : billing ? "On" : "Off", functions: fns ? fns.length : null, apps: appsTxt, sites: siteTxt || null, dbs: dbTxt || null, domains: text(doms.map((d) => d.name)) || null },
          nodes: {
            billing: billing == null ? undefined : <Badge tone={billing ? "green" : "amber"}>{billing ? "On" : "Off"}</Badge>,
            sites: lines(sites.map((s) => <>{s.name}{meta<string>(s, "defaultUrl") && <> · <a href={meta<string>(s, "defaultUrl")} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-accent hover:underline break-all">{meta<string>(s, "defaultUrl")}</a></>}</>)),
            dbs: lines(dbs.map((d) => `${meta<string>(d, "kind")} · ${meta<string>(d, "location") ?? "region n/a"}`)),
            domains: lines(doms.map((d) => d.name)),
          },
        } satisfies GridRow;
      }),
    };
  }

  if (tab === "github") {
    const repos = of("repo");
    return {
      syncedAt: latest(repos.map((r) => r.lastFetchedAt)),
      cols: [
        { key: "repo", header: "Repository", sticky: true },
        { key: "visibility", header: "Visibility" },
        { key: "branch", header: "Default branch", hideSm: true },
        { key: "commitAt", header: "Last commit", kind: "date" },
        { key: "author", header: "Author", hideSm: true },
        { key: "prs", header: "Open PRs", kind: "num", hideSm: true },
        { key: "ci", header: "CI" },
        { key: "project", header: "Core project" },
      ],
      rows: repos.map((r) => {
        const c = meta<{ date?: string; author?: string; url?: string } | null>(r, "lastCommit");
        const run = meta<{ status: string; conclusion: string | null; url: string } | null>(r, "lastRun");
        const prs = meta<number | null>(r, "openPrs");
        const ci = run ? (run.conclusion ?? run.status) : null;
        const vis = meta<string>(r, "visibility");
        const missing = [!c && "commitAt", !c && "author", prs == null && "prs", r.dataStatus !== "verified" && "repo"].filter(Boolean) as string[];
        return {
          ...base(r),
          missing,
          cells: { repo: meta<string>(r, "fullName") ?? r.name, visibility: vis ?? null, branch: meta<string>(r, "defaultBranch") ?? null, commitAt: c?.date ?? null, author: c?.author ?? null, prs: prs ?? null, ci: ci ?? "No runs", project: base(r).projectName },
          nodes: {
            repo: <a href={meta<string>(r, "url")} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 font-medium hover:text-accent">{meta<string>(r, "fullName") ?? r.name}<ExternalLink className="size-3 text-muted" /></a>,
            visibility: vis ? <Badge tone={vis === "public" ? "blue" : "neutral"}>{vis}</Badge> : undefined,
            ci: ci ? <Badge tone={ci === "success" ? "green" : ci === "failure" || ci === "timed_out" ? "red" : "neutral"}>{ci}</Badge> : <span className="text-xs text-muted">No runs</span>,
          },
        };
      }),
    };
  }

  if (tab === "play") {
    const apps = of("playApp");
    return {
      syncedAt: latest(apps.map((r) => r.lastFetchedAt)),
      cols: [
        { key: "package", header: "Package name", sticky: true },
        { key: "name", header: "App name" },
        { key: "track", header: "Track & version" },
        { key: "state", header: "State" },
        { key: "project", header: "Core project" },
      ],
      rows: apps.map((r) => {
        const tracks = meta<{ track: string; releases: { name: string | null; status: string | null; versionCodes: string[] }[] }[]>(r, "tracks") ?? [];
        const rel = tracks.flatMap((t) => t.releases.map((x) => `${t.track}: ${x.name ?? x.versionCodes.join(",") ?? "—"}${x.status ? ` (${x.status})` : ""}`));
        const live = !!meta<boolean>(r, "live");
        const state = live ? "Live" : r.dataStatus === "notPublished" ? "Not published" : r.dataStatus === "verified" ? "Not live" : statusWord(r.dataStatus);
        const bad = r.dataStatus !== "verified" && r.dataStatus !== "notPublished";
        return {
          ...base(r),
          missing: bad ? ["state"] : [],
          cells: { package: meta<string>(r, "packageName") ?? r.externalId, name: r.name, track: rel.join("; ") || null, state, project: base(r).projectName },
          nodes: {
            track: lines(rel),
            state: <Badge tone={live ? "green" : bad ? "red" : "amber"}>{state}</Badge>,
          },
        };
      }),
    };
  }

  if (tab === "asc") {
    const apps = of("iosApp");
    return {
      syncedAt: latest(apps.map((r) => r.lastFetchedAt)),
      cols: [
        { key: "bundle", header: "Bundle ID", sticky: true },
        { key: "name", header: "App name" },
        { key: "version", header: "Version" },
        { key: "stage", header: "Stage" },
        { key: "project", header: "Core project" },
      ],
      rows: apps.map((r) => ({
        ...base(r),
        missing: r.dataStatus !== "verified" ? ["stage"] : [],
        cells: { bundle: meta<string>(r, "bundleId") ?? r.externalId, name: r.name, version: meta<string>(r, "version") ?? null, stage: meta<string>(r, "stage") ?? null, project: base(r).projectName },
      })),
    };
  }

  // Overview — pratyek Core project, ek row.
  const rows: GridRow[] = projectRows.map((p) => {
    const mine = all.filter((r) => r.mapping.status === "mapped" && r.mapping.projectId === p.id);
    const cloud = mine.filter((r) => r.type === "gcpProject");
    const repos = mine.filter((r) => r.type === "repo");
    const appCount = (pl: string) => mine.filter((r) => r.type === "firebaseApp" && r.metadata.platform === pl).length;
    const hasAndroid = appCount("android") > 0;
    const unmapped = all.filter((r) => r.mapping.status === "suggested" && r.mapping.suggested === p.id).length;
    const naming = mismatches.find((m) => m.projectId === p.id)?.issues ?? [];
    const gaps: string[] = [];
    if (!cloud.length) gaps.push("Cloud project");
    if (!repos.length) gaps.push("GitHub repo");
    if (hasAndroid && !p.play) gaps.push("Google Play");
    const playTxt = p.play ? (p.play.live ? `Live${p.play.version ? ` ${p.play.version}` : ""}` : "Not live") : null;
    const fixHref = naming.length ? "/registry/pending?tab=mismatch" : unmapped || gaps.length ? "/registry/pending" : null;
    return {
      id: p.id,
      projectId: p.id,
      projectName: p.name,
      mapping: "mapped" as MapState,
      fix: fixHref,
      missing: [...(!cloud.length ? ["cloud"] : []), ...(!repos.length ? ["repo"] : []), ...(hasAndroid && !p.play ? ["play"] : [])],
      missingProviders: [!cloud.length && "gcp", !repos.length && "github", hasAndroid && !p.play && "play"].filter(Boolean) as string[],
      cells: {
        project: p.name,
        cloud: text(cloud.map((c) => meta<string>(c, "projectId") ?? c.name)) || null,
        repo: text(repos.map((r) => meta<string>(r, "fullName") ?? r.name)) || null,
        web: appCount("web"),
        android: appCount("android"),
        ios: appCount("ios"),
        play: playTxt,
        commit: p.lastCommit?.date ?? null,
        deploy: p.lastDeploy?.time ?? null,
        unmapped,
        missingTxt: gaps.join("; ") || null,
        naming: naming.length,
      },
    };
  });
  return {
    syncedAt: latest(all.filter((r) => r.provider !== "rdap").map((r) => r.lastFetchedAt)),
    cols: [
      { key: "project", header: "Core project", sticky: true },
      { key: "cloud", header: "Cloud project" },
      { key: "repo", header: "GitHub repo" },
      { key: "web", header: "Web", kind: "num", hideSm: true },
      { key: "android", header: "Android", kind: "num", hideSm: true },
      { key: "ios", header: "iOS", kind: "num", hideSm: true },
      { key: "play", header: "Google Play" },
      { key: "commit", header: "Last commit", kind: "date", hideSm: true },
      { key: "deploy", header: "Last deploy", kind: "date", hideSm: true },
      { key: "unmapped", header: "Unmapped", kind: "num" },
      { key: "missingTxt", header: "Missing", hideSm: true },
      { key: "naming", header: "Naming", kind: "num", hideSm: true },
    ],
    rows,
    note: "Unmapped = suggested resources waiting for this project. Missing = no cloud project, no repo, or an Android app without a Play listing. Naming = naming mismatches.",
  };
}

const statusWord = (s: DataStatus) => ({ verified: "Verified", notConnected: "Not connected", permissionDenied: "Permission denied", syncFailed: "Sync failed", notAvailable: "Not available", notPublished: "Not published" })[s];

// ── Grid UI ──────────────────────────────────────────────────────────

const hasIssue = (r: GridRow, tab: Tab) => (tab === "overview" ? r.missing.length > 0 || Number(r.cells.unmapped) > 0 || Number(r.cells.naming) > 0 : r.mapping === "pending" || r.missing.length > 0);

function GridView({ tab, grid, projects, loading, syncStatus }: { tab: Tab; grid: Grid; projects: { id: string; name: string }[]; loading: boolean; syncStatus?: string }) {
  const [q, setQ] = useState("");
  const [project, setProject] = useState("");
  const [mapping, setMapping] = useState("");
  const [provider, setProvider] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const overview = tab === "overview";

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    const out = grid.rows.filter((r) => {
      if (project && (project === "none" ? r.projectId : r.projectId !== project && !(overview && r.id === project))) return false;
      if (overview) {
        if (provider && !r.missingProviders?.includes(provider)) return false;
        if (mapping === "issues" && !hasIssue(r, tab)) return false;
        if (mapping === "clean" && hasIssue(r, tab)) return false;
      } else if (mapping && r.mapping !== mapping) return false;
      return !s || Object.values(r.cells).some((v) => String(v ?? "").toLowerCase().includes(s));
    });
    if (!sort) return out;
    const val = (r: GridRow) => r.cells[sort.key];
    return [...out].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      if (x == null || x === "") return y == null || y === "" ? 0 : 1; // rikame nehmi shevti
      if (y == null || y === "") return -1;
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * sort.dir;
    });
  }, [grid.rows, q, project, mapping, provider, sort, overview, tab]);

  const counts = useMemo(() => {
    const g = grid.rows;
    return {
      total: g.length,
      mapped: g.filter((r) => r.mapping === "mapped").length,
      pending: g.filter((r) => r.mapping === "pending").length,
      ignored: g.filter((r) => r.mapping === "ignored").length,
      missing: g.filter((r) => r.missing.length > 0).length,
      issues: g.filter((r) => hasIssue(r, tab)).length,
    };
  }, [grid.rows, tab]);

  const exportRows = () =>
    rows.map((r) => {
      const o: Record<string, unknown> = {};
      for (const c of grid.cols) o[c.header] = r.cells[c.key] ?? "";
      if (!overview) o["Mapping"] = r.mapping;
      o["Needs attention"] = r.missing.length || r.mapping === "pending" || (overview && hasIssue(r, tab)) ? "yes" : "no";
      return o;
    });
  const stamp = new Date().toISOString().slice(0, 10);
  const csv = () => downloadCsv(`registry-${tab}-${stamp}.csv`, exportRows());
  const excel = () => downloadExcel(`registry-${tab}-${stamp}.xls`, TAB_LABEL[tab], exportRows());

  const tiles: { label: string; value: number; tone: string }[] = overview
    ? [
        { label: "Core projects", value: counts.total, tone: "" },
        { label: "With issues", value: counts.issues, tone: counts.issues ? "amber" : "" },
        { label: "Missing cloud / repo / Play", value: counts.missing, tone: counts.missing ? "red" : "" },
        { label: "Unmapped (suggested)", value: grid.rows.reduce((n, r) => n + Number(r.cells.unmapped), 0), tone: "amber" },
        { label: "Naming mismatches", value: grid.rows.filter((r) => Number(r.cells.naming) > 0).length, tone: "amber" },
      ]
    : [
        { label: "Total", value: counts.total, tone: "" },
        { label: "Mapped", value: counts.mapped, tone: "green" },
        { label: "Pending", value: counts.pending, tone: counts.pending ? "amber" : "" },
        { label: "Ignored", value: counts.ignored, tone: "" },
        { label: "Missing data", value: counts.missing, tone: counts.missing ? "red" : "" },
      ];
  const toneCls: Record<string, string> = { green: "text-emerald-600 dark:text-emerald-400", amber: "text-amber-600 dark:text-amber-400", red: "text-rose-600 dark:text-rose-400", "": "text-text" };

  const toggle = (k: string) => setSort((s) => (s?.key !== k ? { key: k, dir: 1 } : s.dir === 1 ? { key: k, dir: -1 } : null));
  const head = (c: Col): ReactNode => {
    const on = sort?.key === c.key;
    const Icon = !on ? ArrowUpDown : sort.dir === 1 ? ArrowUp : ArrowDown;
    return (
      <button type="button" onClick={() => toggle(c.key)} className={cn("inline-flex items-center gap-1 uppercase", on ? "text-text" : "hover:text-text")}>
        {c.header}
        <Icon className={cn("size-3", !on && "opacity-40")} />
      </button>
    );
  };

  const show = (c: Col, r: GridRow): ReactNode => {
    const v = r.cells[c.key];
    if (r.nodes?.[c.key]) return r.nodes[c.key];
    if (v == null || v === "") return r.missing.includes(c.key) ? <span className="text-xs font-medium text-rose-600 dark:text-rose-400">Missing</span> : <span className="text-muted">—</span>;
    if (c.kind === "date") return <span title={shortDate(String(v))} className="text-xs whitespace-nowrap">{ago(String(v))}</span>;
    if (c.key === "project" && overview && r.projectId)
      return (
        <span className="inline-flex items-center gap-1.5 font-medium">
          <ProjectLogo projectId={r.projectId} name={String(v)} size="xs" />
          {v}
        </span>
      );
    if (c.key === "project" && !overview) return r.projectId ? <span className="inline-flex items-center gap-1.5 font-medium"><ProjectLogo projectId={r.projectId} name={String(v)} size="xs" />{v}</span> : <Badge tone={r.mapping === "ignored" ? "neutral" : "amber"}>{r.mapping === "ignored" ? "Ignored" : "Unmapped"}</Badge>;
    if (overview && (c.key === "unmapped" || c.key === "naming")) return Number(v) > 0 ? <Badge tone="amber">{v}</Badge> : <span className="text-muted">0</span>;
    if (overview && c.key === "missingTxt") return <Badge tone="red">{v}</Badge>;
    return <span className={cn("text-xs sm:text-sm", c.kind === "num" && "tabular-nums")}>{v}</span>;
  };

  const fix = (r: GridRow) =>
    r.fix ? (
      <Link to={r.fix} onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap text-accent hover:underline">
        <Wrench className="size-3" /> Fix in Pending Mappings
      </Link>
    ) : null;

  const columns: Column<GridRow>[] = [
    ...grid.cols.map((c) => ({ key: c.key, header: head(c), hideSm: c.hideSm, sticky: c.sticky, cell: (r: GridRow) => show(c, r) })),
    { key: "_fix", header: "", cell: (r: GridRow) => fix(r) },
  ];
  // Rikame / na-jodlela = spasht rang (amber = na-jodlela, rose = data nahi).
  const rowClass = (r: GridRow) => (r.missing.length > 0 ? "bg-rose-500/5" : r.mapping === "pending" || (overview && hasIssue(r, tab)) ? "bg-amber-500/5" : r.mapping === "ignored" ? "opacity-70" : undefined);
  const lead = grid.cols[0];

  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map((t) => (
          <Card key={t.label} className="px-3 py-2.5">
            <p className={cn("text-xl font-semibold tabular-nums", toneCls[t.tone])}>{loading ? "…" : t.value}</p>
            <p className="text-[11px] text-muted">{t.label}</p>
          </Card>
        ))}
      </div>

      <div className="mb-3 flex flex-col gap-2 lg:flex-row lg:items-center">
        <div className="flex items-center gap-2 lg:contents">
          <Input icon={<Search className="size-4" />} placeholder="Search this grid" value={q} onChange={(e) => setQ(e.target.value)} className="lg:max-w-64" />
          <FilterMenu
            className="lg:order-last lg:ml-0"
            active={(overview && provider ? 1 : 0) + (project ? 1 : 0) + (mapping ? 1 : 0)}
            onReset={() => {
              setProvider("");
              setProject("");
              setMapping("");
            }}
          >
            {overview && (
              <FilterField label="Provider">
                <Select value={provider} onChange={(e) => setProvider(e.target.value)} aria-label="Provider">
                  <option value="">All providers</option>
                  {Object.entries(PROVIDER_OF)
                    .filter(([k]) => k !== "asc")
                    .map(([k, v]) => (
                      <option key={k} value={k}>
                        Missing {v}
                      </option>
                    ))}
                </Select>
              </FilterField>
            )}
            <FilterField label="Core project">
              <Select value={project} onChange={(e) => setProject(e.target.value)} aria-label="Core project">
                <option value="">All Core projects</option>
                {!overview && <option value="none">Not mapped to a project</option>}
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label={overview ? "Issues" : "Mapping"}>
              <Select value={mapping} onChange={(e) => setMapping(e.target.value)} aria-label={overview ? "Issues" : "Mapping"}>
                {overview ? (
                  <>
                    <option value="">All projects</option>
                    <option value="issues">With issues</option>
                    <option value="clean">No issues</option>
                  </>
                ) : (
                  <>
                    <option value="">Mapped, pending, ignored</option>
                    <option value="mapped">Mapped</option>
                    <option value="pending">Pending</option>
                    <option value="ignored">Ignored</option>
                  </>
                )}
              </Select>
            </FilterField>
          </FilterMenu>
        </div>
        <div className="flex items-center gap-2 lg:ml-auto">
          <span className="mr-1 text-[11px] text-muted" title={syncStatus ? `Integration: ${syncStatus}` : undefined}>
            Last synced: {grid.syncedAt ? shortDate(grid.syncedAt) : "never"}
          </span>
          <Button size="sm" icon={<Download className="size-3.5" />} onClick={csv} disabled={rows.length === 0}>
            CSV
          </Button>
          <Button size="sm" icon={<Download className="size-3.5" />} onClick={excel} disabled={rows.length === 0}>
            Excel
          </Button>
        </div>
      </div>
      {grid.note && <p className="mb-2 text-[11px] text-muted">{grid.note}</p>}

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={loading}
        rowClass={rowClass}
        empty={<EmptyState title="Nothing to show" description="No rows match these filters, or the provider has not returned data yet." />}
        card={(r) => (
          <div className="space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 font-medium break-words">{show(lead, r)}</div>
              {!overview && <Badge tone={r.mapping === "mapped" ? "green" : r.mapping === "pending" ? "amber" : "neutral"}>{r.mapping === "pending" ? "Pending" : r.mapping === "mapped" ? "Mapped" : "Ignored"}</Badge>}
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
              {grid.cols.slice(1).map((c) => (
                <div key={c.key} className="contents">
                  <dt className="text-muted">{c.header}</dt>
                  <dd className="min-w-0 break-words">{show(c, r)}</dd>
                </div>
              ))}
            </dl>
            {fix(r)}
          </div>
        )}
      />
    </>
  );
}

// ── Excel (.xls = HTML table; Excel khol-to) ─────────────────────────

function downloadExcel(filename: string, title: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const heads = Object.keys(rows[0]);
  const html = `<html><head><meta charset="utf-8"></head><body><table><caption>${esc(title)}</caption><tr>${heads.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>${rows
    .map((r) => `<tr>${heads.map((h) => `<td>${esc(r[h])}</td>`).join("")}</tr>`)
    .join("")}</table></body></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: "application/vnd.ms-excel;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}
