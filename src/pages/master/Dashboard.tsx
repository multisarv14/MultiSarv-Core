import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Lock } from "lucide-react";
import { Link } from "react-router-dom";

import { cachedQueues, fetchProjectQueues, projectQueueItems } from "@/components/layout/projectQueues";
import { ProjectMark } from "@/components/layout/ProjectSwitcher";
import { rise } from "@/components/ui/motion";
import { PageHeader } from "@/components/ui/data";
import { Badge, Card, Skeleton, type Tone } from "@/components/ui/primitives";
import { PRIORITY_RANK, useTickets, type Ticket as TicketRow, type TicketKind } from "@/api/tickets";
import { projectBase, type ProjectDef } from "@/config/projects";
import { useProjectAuth } from "@/context/auth";
import { useCompany } from "@/context/company";
import { allows } from "@/context/project";
import { canModule, isMaster, isSuper, useAdmin, useRoleName, useVisibleProjects } from "@/context/session";
import { t, type MsgKey } from "@/i18n";

import { WhatNeedsMe } from "./HomeToday";

export function NoProjects() {
  return (
    <Card className="animate-pop mx-auto max-w-md p-8 text-center">
      <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-surface-2 text-muted">
        <Lock className="size-5" />
      </span>
      <p className="mt-4 text-sm font-semibold">{t("access.home.noProjects")}</p>
      <p className="mt-1 text-xs text-muted">{t("access.home.noProjectsHint")}</p>
    </Card>
  );
}

/** Ek project chi oli — connection ani pending queues. */
function ProjectRow({ project, index }: { project: ProjectDef; index: number }) {
  const auth = useProjectAuth(project);
  const isAdmin = auth.status === "admin";
  const menus = isAdmin ? auth.menus : [];
  // Projects page ani project shell hich key vapartat — cache share.
  const { data, isLoading } = useQuery({
    queryKey: [project.id, "queues"],
    queryFn: () => fetchProjectQueues(project),
    enabled: isAdmin,
    staleTime: 30_000,
    // Magchya veli che counts lagech; nave lagech maag (updatedAt 0 = juna).
    initialData: () => cachedQueues(project),
    initialDataUpdatedAt: 0,
  });
  const queues = projectQueueItems(project, data);

  return (
    <li className="animate-rise" style={{ ["--accent" as string]: project.accent, ...rise(index + 4) }}>
      {/* Grid: badge nehami tyach column madhe — queues aslya / naslya projects chi oli sarkhich. */}
      <div className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 rounded-xl px-3 py-3 transition hover:bg-surface-2/60 sm:grid-cols-[minmax(0,1fr)_auto_9.5rem]">
        <Link to={`${projectBase(project)}`} className="flex min-w-0 items-center gap-3">
          <ProjectMark project={project} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold group-hover:text-accent">{project.name}</span>
            <span className="block truncate text-[11px] text-muted" title={project.tagline}>
              {project.tagline}
            </span>
          </span>
        </Link>
        <div className="order-last col-span-2 flex flex-wrap items-center gap-2 empty:hidden sm:order-none sm:empty:flex sm:col-span-1 sm:justify-end">
          {queues.map((q) => {
            const open = isAdmin && allows(menus, q.menu);
            return (
              <Link
                key={q.to}
                to={open ? `${projectBase(project)}/${q.to}` : `${projectBase(project)}`}
                title={t("home.pendingQueue", { label: q.label })}
                className="flex min-w-16 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs transition hover:border-accent/40"
              >
                {open ? <q.icon className="size-3.5 text-muted" /> : <Lock className="size-3.5 text-muted/60" />}
                {open && isLoading ? <Skeleton className="h-4 w-5" /> : <span className="font-semibold tabular">{open ? (q.value ?? 0) : "—"}</span>}
              </Link>
            );
          })}
        </div>
        <div className="flex items-center justify-end gap-2 whitespace-nowrap">
          {auth.status === "admin" ? (
            <Badge tone="green" dot>
              {t("home.connected")}
            </Badge>
          ) : auth.status === "loading" ? (
            <Badge>{t("home.checking")}</Badge>
          ) : auth.status === "error" ? (
            <Badge tone="amber">{t("access.home.offline")}</Badge>
          ) : !project.builtIn && !project.firebase ? (
            // Same rule as the Projects page — a project with no Firebase connection is "Not connected", not an access problem.
            <Badge tone="amber">{t("projects.notConnected")}</Badge>
          ) : (
            <Badge tone="red">{t("home.noAdmin")}</Badge>
          )}
          <ArrowRight className="size-4 text-muted transition group-hover:translate-x-0.5 group-hover:text-accent" />
        </div>
      </div>
    </li>
  );
}

/** Tickets of one kind — only if the module is visible (otherwise no query). Newest first. */
function useTicketStats(kind: TicketKind, enabled: boolean, scoped: boolean, uid: string) {
  const { data } = useTickets(kind, scoped, enabled);
  if (!enabled) return null;
  if (!data) return { loading: true as const, uat: [] as TicketRow[], mine: [] as TicketRow[] };
  const newest = (a: TicketRow, b: TicketRow) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0);
  const live = data.filter((x) => x.status !== "closed");
  return {
    loading: false as const,
    uat: live.filter((x) => x.status === "uat").sort(newest),
    mine: live.filter((x) => x.assignedTo?.uid === uid),
  };
}

const STATUS_KEY: Record<TicketRow["status"], MsgKey> = {
  open: "tickets.status.open",
  inProcess: "tickets.status.inProcess",
  uat: "tickets.status.uat",
  closed: "tickets.status.closed",
  hold: "tickets.status.hold",
};
const STATUS_TONE: Record<TicketRow["status"], Tone> = { open: "blue", inProcess: "amber", uat: "cyan", closed: "green", hold: "violet" };

/**
 * Home — "What needs me today" first (Sarvi errors, pending deploys, UAT tickets, sync errors),
 * then my open tickets and the projects list. Each row only shows if the user can see that area.
 */
export function Dashboard() {
  const me = useAdmin();
  const sup = isSuper(me);
  const roleName = useRoleName(me);
  const projects = useVisibleProjects(me);
  const company = useCompany();

  const seeClient = canModule(me, "clientTickets", "view");
  const seeDev = canModule(me, "devTickets", "view");
  // Only Master reads the tickets collection directly; everyone else gets the server-scoped list (Project Access).
  const client = useTicketStats("client", seeClient, !isMaster(me), me.uid);
  const dev = useTicketStats("dev", seeDev, !isMaster(me), me.uid);

  const mine = [...(dev?.mine ?? []), ...(client?.mine ?? [])].sort(
    (a, b) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0),
  );
  const uat = client || dev ? [...(client?.uat ?? []), ...(dev?.uat ?? [])].sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0)) : null;
  const role = sup ? t("access.role.superAdmin") : roleName || t("access.role.admin");

  return (
    <>
      <PageHeader title={t("master.nav.home")} description={`${t("master.dash.role", { role })} · ${company?.name || t("home.title")}`} />

      <WhatNeedsMe isSuper={sup} canRegistry={canModule(me, "projectRegistry", "view")} uat={uat} uatLoading={!!(client?.loading || dev?.loading)} />

      {(client || dev) && (
        <section className="mb-6">
          <h2 className="text-sm font-semibold">{t("master.dash.myWork")}</h2>
          <p className="mb-2 text-xs text-muted">{t("master.dash.myWorkHint")}</p>
          <div className="overflow-hidden rounded-xl border border-border bg-surface/60">
            {(client?.loading || dev?.loading) && !mine.length ? (
              <div className="space-y-2 p-4">
                <Skeleton className="h-9" />
                <Skeleton className="h-9" />
              </div>
            ) : mine.length === 0 ? (
              <p className="px-4 py-4 text-sm text-muted">{t("master.dash.myWorkEmpty")}</p>
            ) : (
              <ul className="divide-y divide-border">
                {mine.slice(0, 6).map((x) => (
                  <li key={x.id}>
                    <Link to={`/${x.kind === "dev" ? "dev" : "client"}-tickets/${x.id}`} className="flex items-center gap-3 px-4 py-2.5 text-sm transition hover:bg-surface-2/60">
                      <span className="w-14 shrink-0 font-mono text-xs text-muted">#{x.number}</span>
                      <span className="min-w-0 flex-1 truncate font-medium">{x.title}</span>
                      <Badge tone={STATUS_TONE[x.status]}>{t(STATUS_KEY[x.status])}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      <section>
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-sm font-semibold">{t("master.dash.overview")}</h2>
          <Link to="/projects" className="text-xs font-medium text-accent hover:underline">
            {t("act.viewAll")}
          </Link>
        </div>
        {projects.length === 0 ? (
          <NoProjects />
        ) : (
          <ul className="overflow-hidden rounded-xl border border-border bg-surface/60 p-1">
            {projects.map((p, i) => (
              <ProjectRow key={p.id} project={p} index={i} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
