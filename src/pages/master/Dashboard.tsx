import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Lock, Plug } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

import { CoreLogo } from "@/components/BrandLogos";
import { cachedQueues, fetchProjectQueues, projectQueueItems } from "@/components/layout/projectQueues";
import { ProjectMark } from "@/components/layout/ProjectSwitcher";
import { rise } from "@/components/ui/motion";
import { PageHeader } from "@/components/ui/data";
import { Badge, Card, Skeleton, type Tone } from "@/components/ui/primitives";
import { PRIORITY_RANK, useTickets, type Ticket as TicketRow, type TicketKind, type TicketPick } from "@/api/tickets";
import { projectBase, type ProjectDef } from "@/config/projects";
import { useProjectAuth } from "@/context/auth";
import { useCompany } from "@/context/company";
import { allows } from "@/context/project";
import { canModule, isMaster, isSuper, useAdmin, useRoleName, useVisibleProjects } from "@/context/session";
import { t, type MsgKey } from "@/i18n";

import { WhatNeedsMe } from "./HomeToday";
import { SarviAsks } from "./SarviAsks";
import { pickLabel } from "./tickets/shared";
import { DEFAULT_VIEW, pickCounts, saveView } from "./tickets/view";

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
/** Same rule as the Projects page: no Firebase connection = "Not connected" (not an access problem). */
const isNotConnected = (p: ProjectDef) => !p.builtIn && !p.firebase;

function ProjectRow({ project, index, canConnect }: { project: ProjectDef; index: number; canConnect: boolean }) {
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

  // No Firebase connection yet: one clear "Not connected · Connect" state instead of a row of dashes.
  if (isNotConnected(project)) {
    return (
      <li className="animate-rise" style={{ ["--accent" as string]: project.accent, ...rise(index + 4) }}>
        <div className="group flex items-center gap-4 rounded-xl px-3 py-3 transition hover:bg-surface-2/60">
          <Link to={`${projectBase(project)}`} className="flex min-w-0 flex-1 items-center gap-3">
            <ProjectMark project={project} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold group-hover:text-accent">{project.name}</span>
              <span className="block truncate text-[11px] text-muted" title={project.tagline}>
                {project.tagline}
              </span>
            </span>
          </Link>
          <div className="flex items-center gap-2 whitespace-nowrap">
            <Badge tone="amber">{t("projects.notConnected")}</Badge>
            {canConnect && (
              <Link to="/projects" className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium transition hover:border-accent/40 hover:text-accent">
                <Plug className="size-3.5" />
                {t("projects.connect.cta")}
              </Link>
            )}
          </div>
        </div>
      </li>
    );
  }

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
                <span className="text-muted">{q.label}</span>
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
          ) : (
            <Badge tone="red">{t("home.noAdmin")}</Badge>
          )}
          <ArrowRight className="size-4 text-muted transition group-hover:translate-x-0.5 group-hover:text-accent" />
        </div>
      </div>
    </li>
  );
}

// DEV-000221: the Home cards are the Tickets page buttons (Working / Pending / Live / Hold) with the SAME count function
// (`pickCounts`), so a card always shows the number its button shows. Project filter: none (all projects).
type Counts = Record<TicketPick, number>;
const NO_COUNTS: Counts = { working: 0, pending: 0, live: 0, closed: 0, discarded: 0, hold: 0 };

/** Tickets of one kind — only if the module is visible (otherwise no query). Newest first. */
function useTicketStats(kind: TicketKind, enabled: boolean, scoped: boolean, uid: string) {
  const { data } = useTickets(kind, scoped, enabled);
  if (!enabled) return null;
  if (!data) return { loading: true as const, uat: [] as TicketRow[], asks: [] as TicketRow[], mine: [] as TicketRow[], counts: NO_COUNTS };
  const newest = (a: TicketRow, b: TicketRow) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0);
  const live = data.filter((x) => x.status !== "closed");
  const counts = pickCounts(data, "");
  return {
    loading: false as const,
    // Tickets waiting for the owner: UAT - Testing and Ready for Approval.
    uat: live.filter((x) => x.status === "uat" || x.status === "readyForApproval").sort(newest),
    // Hold - Waiting for you: Sarvi asked and stopped.
    asks: live.filter((x) => x.status === "hold" && x.holdReason === "waitingYou").sort(newest),
    mine: live.filter((x) => x.assignedTo?.uid === uid),
    counts,
  };
}

const CARDS: { status: TicketPick; tone: string }[] = [
  { status: "working", tone: "text-amber-600 dark:text-amber-400" },
  { status: "pending", tone: "text-accent" },
  { status: "live", tone: "text-emerald-600 dark:text-emerald-400" },
  { status: "hold", tone: "text-violet-600 dark:text-violet-400" },
];

/** Big counts of Dev tickets by button. A click opens the Dev Tickets list on that same button (same saved view the list uses). */
function SummaryCards({ counts, loading }: { counts: Counts; loading: boolean }) {
  const navigate = useNavigate();
  const open = (status: TicketPick) => {
    saveView("dev", { ...DEFAULT_VIEW, status });
    navigate("/dev-tickets");
  };
  return (
    <section className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Dev ticket summary">
      {CARDS.map((c, i) => (
        <button
          key={c.status}
          type="button"
          onClick={() => open(c.status)}
          style={rise(i)}
          className="animate-rise rounded-xl border border-border bg-surface/60 px-4 py-3 text-left transition hover:border-accent/40 hover:bg-surface-2/60"
        >
          <span className="block text-xs font-medium text-muted">{pickLabel(c.status)}</span>
          <span className="block truncate text-[11px] text-muted/80" title={t(`home.card.${c.status}` as MsgKey)}>
            {t(`home.card.${c.status}` as MsgKey)}
          </span>
          {loading ? <Skeleton className="mt-1 h-8 w-12" /> : <span className={`mt-0.5 block text-3xl font-semibold tabular ${c.tone}`}>{counts[c.status]}</span>}
        </button>
      ))}
    </section>
  );
}

const STATUS_KEY: Record<TicketRow["status"], MsgKey> = {
  open: "tickets.status.open",
  inProcess: "tickets.status.inProcess",
  uat: "tickets.status.uat",
  readyForApproval: "tickets.status.readyForApproval",
  approved: "tickets.status.approved",
  live: "tickets.status.live",
  closed: "tickets.status.closed",
  hold: "tickets.status.hold",
};
const STATUS_TONE: Record<TicketRow["status"], Tone> = {
  open: "blue",
  inProcess: "amber",
  uat: "cyan",
  readyForApproval: "accent",
  approved: "blue",
  live: "green",
  closed: "neutral",
  hold: "violet",
};

/** One group of "my open tickets" (hidden when empty). */
function MineGroup({ title, list }: { title: string; list: TicketRow[] }) {
  if (!list.length) return null;
  return (
    <div className="border-b border-border last:border-b-0">
      <p className="bg-surface-2/50 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
        {title} · {list.length}
      </p>
      <ul className="divide-y divide-border">
        {list.slice(0, 5).map((x) => (
          <li key={x.id}>
            <Link to={`/${x.kind === "dev" ? "dev" : "client"}-tickets/${x.id}`} className="flex items-center gap-3 px-4 py-2.5 text-sm transition hover:bg-surface-2/60">
              <span className="w-14 shrink-0 font-mono text-xs text-muted">#{x.number}</span>
              <span className="min-w-0 flex-1 truncate font-medium">{x.title}</span>
              <Badge tone={STATUS_TONE[x.status]}>{t(STATUS_KEY[x.status])}</Badge>
            </Link>
          </li>
        ))}
      </ul>
      {list.length > 5 && <p className="px-4 pb-2 text-xs text-muted">+{list.length - 5} more</p>}
    </div>
  );
}

/**
 * Home — summary cards, Sarvi status, "What needs me today" first (Sarvi errors, pending deploys, UAT tickets, sync errors),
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
  const asks = [...(dev?.asks ?? []), ...(client?.asks ?? [])];
  const role = sup ? t("access.role.superAdmin") : roleName || t("access.role.admin");

  return (
    <>
      <PageHeader
        title={
          <span className="inline-flex items-center gap-2">
            <CoreLogo animate className="size-6" />
            {t("master.nav.home")}
          </span>
        }
        description={`${t("master.dash.role", { role })} · ${company?.name || t("home.title")}`}
      />

      {dev && <SummaryCards counts={dev.counts} loading={dev.loading} />}

      {sup && <SarviAsks tickets={asks} />}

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
              <>
                <MineGroup title="Waiting for your testing" list={mine.filter((x) => x.status === "uat" || x.status === "readyForApproval")} />
                <MineGroup title="Other open tickets" list={mine.filter((x) => x.status !== "uat" && x.status !== "readyForApproval")} />
              </>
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
            {[...projects].sort((a, b) => Number(isNotConnected(a)) - Number(isNotConnected(b))).map((p, i) => (
              <ProjectRow key={p.id} project={p} index={i} canConnect={sup} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
