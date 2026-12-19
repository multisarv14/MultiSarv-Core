import { AlertTriangle, ArrowLeft, ExternalLink } from "lucide-react";
import { Link, useParams } from "react-router-dom";

import { dayDate, shortDate, TYPE_LABEL, useRegProject, type Resource, type ResourceType } from "@/api/registry";
import { ProjectLogo } from "@/components/ProjectMark";
import { ErrorState } from "@/components/ui/data";
import { Badge, Card, CardHeader, EmptyState, KV, Skeleton } from "@/components/ui/primitives";

import { ago, DataBadge, Platforms, useFirebaseProjectId } from "./shared";

const ORDER: ResourceType[] = ["gcpProject", "firebaseApp", "hostingSite", "database", "repo", "playApp", "iosApp", "domain"];

/** Resource cha mukhya tapshil — fakt provider ne dilele fields. */
function detail(r: Resource): string {
  const m = r.metadata;
  switch (r.type) {
    case "gcpProject":
      return [m.projectId, m.billingEnabled === true ? "billing on" : m.billingEnabled === false ? "billing off" : null, Array.isArray(m.functions) ? `${m.functions.length} functions` : null].filter(Boolean).join(" · ");
    case "firebaseApp":
      return [m.platform, m.packageName ?? m.bundleId ?? m.appId].filter(Boolean).join(" · ");
    case "hostingSite":
      return [m.defaultUrl, m.lastRelease?.time ? `released ${ago(m.lastRelease.time)}` : null].filter(Boolean).join(" · ");
    case "database":
      return [m.kind, m.location, m.edition ?? m.tier].filter(Boolean).join(" · ");
    case "repo":
      return [m.visibility, m.defaultBranch, m.lastCommit?.date ? `commit ${ago(m.lastCommit.date)}` : null, typeof m.openPrs === "number" ? `${m.openPrs} open PRs` : null, m.lastRun ? `CI ${m.lastRun.conclusion ?? m.lastRun.status}` : null].filter(Boolean).join(" · ");
    case "playApp":
      return m.live ? `Live ${m.liveVersion ?? ""}` : "Not live";
    case "iosApp":
      return [m.bundleId, m.stage, m.version].filter(Boolean).join(" · ");
    case "domain":
      return m.status ?? "";
    default:
      return "";
  }
}

/** PR-19 — ekach project che sagle: cloud, apps, code, deploys, stores, domains, history. */
export function RegistryProject() {
  const { id } = useParams();
  const { data, isLoading, error, refetch } = useRegProject(id);
  const fbId = useFirebaseProjectId();
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-96" />;
  const { project: p, resources, deployments, domains, activities } = data;
  const groups = ORDER.map((t) => [t, resources.filter((r) => r.type === t)] as const).filter(([, rs]) => rs.length);

  return (
    <>
      <Link to="/registry/projects" className="mb-3 inline-flex items-center gap-1 text-xs text-muted hover:text-text">
        <ArrowLeft className="size-3.5" /> All projects
      </Link>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          <ProjectLogo projectId={p.id} name={p.name} size="lg" />
          <div>
            <h1 className="text-xl font-semibold tracking-tight">{p.name}</h1>
            <p className="mt-1 text-sm text-muted">{p.tagline || p.id}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Platforms p={p.platforms} />
          <DataBadge status={p.syncStatus ?? "notAvailable"} at={p.lastSync} />
        </div>
      </div>

      {p.warnings.length > 0 && (
        <Card className="mb-4 border-amber-500/40 p-4">
          {p.warnings.map((w) => (
            <p key={w} className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-400">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {w}
            </p>
          ))}
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5">
          <div className="space-y-3 text-sm">
            <KV label="Firebase project">{fbId(p.id, p.firebaseProjectId) ?? "—"}</KV>
            <KV label="Last commit">{p.lastCommit?.date ? `${shortDate(p.lastCommit.date)} · ${p.lastCommit.author}` : "—"}</KV>
            <KV label="Last deploy">{p.lastDeploy?.time ? `${shortDate(p.lastDeploy.time)} · ${p.lastDeploy.site}` : "—"}</KV>
            <KV label="Google Play">{p.play ? (p.play.live ? `Live ${p.play.version ?? ""}` : "Not live") : "—"}</KV>
            <KV label="App Store">{p.appStore?.stage ?? "—"}</KV>
            <KV label="Databases">{p.databases.length ? p.databases.map((d) => `${d.kind} (${d.name})`).join(", ") : "—"}</KV>
          </div>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="Recent deployments" subtitle="Firebase Hosting releases" />
          {deployments.length ? (
            <ul className="divide-y divide-border">
              {deployments.slice(0, 8).map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm">
                  <span className="w-40 text-xs text-muted">{shortDate(d.at)}</span>
                  <Badge tone={d.status === "FINALIZED" ? "green" : "neutral"}>{d.type ?? d.status ?? "release"}</Badge>
                  <span className="flex-1 truncate text-xs">{d.actor}</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No deployments found" description="No hosting site is mapped, or it has no releases." />
          )}
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader title="Resources" subtitle="Everything mapped to this project, as read from each provider" />
        {groups.length ? (
          <div className="divide-y divide-border">
            {groups.map(([type, rs]) => (
              <div key={type} className="px-5 py-3">
                <p className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">
                  {TYPE_LABEL[type]} · {rs.length}
                </p>
                <ul className="space-y-1.5">
                  {rs.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium">{r.name}</span>
                      <span className="min-w-0 flex-1 truncate text-xs text-muted">{detail(r)}</span>
                      {r.mapping.mappedBy === "admin" && <Badge tone="violet">Linked by admin</Badge>}
                      {(r.metadata.url || r.metadata.consoleUrl) && (
                        <a href={r.metadata.url ?? r.metadata.consoleUrl} target="_blank" rel="noreferrer" className="text-muted hover:text-text">
                          <ExternalLink className="size-3.5" />
                        </a>
                      )}
                      <DataBadge status={r.dataStatus} at={r.lastFetchedAt} detail={r.statusDetail} compact />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState title="Nothing mapped yet" description="Link resources to this project from Pending Mappings." />
        )}
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Domains" subtitle="Expiry from the registry (RDAP)" />
          {domains.length ? (
            <ul className="divide-y divide-border">
              {domains.map((d) => (
                <li key={d.domain} className="flex items-center gap-2 px-5 py-2.5 text-sm">
                  <span className="flex-1 truncate">{d.domain}</span>
                  <span className="text-xs text-muted">{d.expiry ? `expires ${dayDate(d.expiry)}` : ""}</span>
                  <DataBadge status={d.status} detail={d.detail} compact />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No custom domains" />
          )}
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="History" subtitle="Commits, CI runs, deploys, mapping changes" />
          {activities.length ? (
            <ul className="max-h-[28rem] divide-y divide-border overflow-y-auto">
              {activities.map((a) => (
                <li key={a.id} className="flex items-start gap-3 px-5 py-2.5 text-sm">
                  <span className="w-28 shrink-0 text-xs text-muted">{ago(a.at)}</span>
                  <Badge tone={a.source === "system" ? "violet" : "neutral"}>{a.type}</Badge>
                  <span className="min-w-0 flex-1">
                    {a.url ? (
                      <a href={a.url} target="_blank" rel="noreferrer" className="hover:underline">
                        {a.title}
                      </a>
                    ) : (
                      a.title
                    )}
                    <span className="block text-[11px] text-muted">{a.actor}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No activity yet" />
          )}
        </Card>
      </div>
    </>
  );
}
