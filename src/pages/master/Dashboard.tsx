import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Building2, FolderKanban, IndianRupee, KeyRound, Lock, ShieldCheck, Ticket, Users, Wrench } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";

import { cachedQueues, fetchProjectQueues, projectQueueItems } from "@/components/layout/projectQueues";
import { ProjectMark } from "@/components/layout/ProjectSwitcher";
import { CountUp, rise } from "@/components/ui/motion";
import { PageHeader, StatCard } from "@/components/ui/data";
import { Badge, Card, CardHeader, Skeleton, type Tone } from "@/components/ui/primitives";
import { useSummary } from "@/api/fin";
import { PRIORITY_RANK, useTickets, type Ticket as TicketRow, type TicketKind } from "@/api/tickets";
import { projectBase, type ProjectDef } from "@/config/projects";
import { useProjectAuth } from "@/context/auth";
import { useCompany } from "@/context/company";
import { allows } from "@/context/project";
import { canModule, isDevRoleName, isSuper, useAdmin, useRoleName, useVisibleProjects } from "@/context/session";
import { t, type MsgKey } from "@/i18n";
import { moneyCompact, num } from "@/lib/format";
import { cn } from "@/lib/utils";

import { useAdmins } from "./admins";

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

/** Ticket counts / maza kaam — fakt module asel tar (nahi tar query nahi). */
function useTicketStats(kind: TicketKind, enabled: boolean, scoped: boolean, uid: string) {
  const { data } = useTickets(kind, scoped, enabled);
  if (!enabled) return null;
  if (!data) return { loading: true as const, open: 0, uat: 0, mine: [] as TicketRow[] };
  const live = data.filter((x) => x.status !== "closed");
  return {
    loading: false as const,
    open: live.filter((x) => x.status !== "uat").length,
    uat: live.filter((x) => x.status === "uat").length,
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
 * Master Dashboard — role nusar:
 *  - Super admin: sagle projects, client + dev tickets, yene baki, team, settings, "kon kay pahto".
 *  - Developer: dilele projects, tyache dev tickets (maza kaam), Test mode.
 *  - Itar roles: dilele projects ani Module Access madhle modules (udaharanarth client tickets).
 */
export function Dashboard() {
  const me = useAdmin();
  const sup = isSuper(me);
  const roleName = useRoleName(me);
  const projects = useVisibleProjects(me);
  const { admins } = useAdmins(sup);
  const company = useCompany();
  const go = useNavigate();

  const seeClient = canModule(me, "clientTickets", "view");
  const seeDev = canModule(me, "devTickets", "view");
  const client = useTicketStats("client", seeClient, false, me.uid);
  const dev = useTicketStats("dev", seeDev, !sup, me.uid);
  const { data: summary, isLoading: summaryLoading } = useSummary(undefined, undefined, sup);
  const outstanding = summary ? Object.values(summary.projects).reduce((n, p) => n + p.outstanding, 0) : 0;

  const mine = [...(dev?.mine ?? []), ...(client?.mine ?? [])].sort(
    (a, b) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0),
  );
  const role = sup ? t("access.role.superAdmin") : roleName || t("access.role.admin");

  const shortcuts = [
    { to: "/settings/users", icon: Users, label: "master.nav.users" as const },
    { to: "/settings/access", icon: KeyRound, label: "master.nav.access" as const },
    { to: "/settings/company", icon: Building2, label: "master.nav.company" as const },
  ];

  // Role nusar stat cards (je disat nahi te kadhich yet nahi).
  const stats: ReactNode[] = [
    <StatCard key="p" index={0} label={t("master.nav.projects")} icon={<FolderKanban className="size-4" />} value={<CountUp value={projects.length} format={num} />} />,
  ];
  if (client)
    stats.push(
      <StatCard key="c" onClick={() => go("/client-tickets")} index={1} tone="blue" label={t("master.dash.openClient")} icon={<Ticket className="size-4" />} loading={client.loading} value={<CountUp value={client.open} format={num} />} hint={client.uat ? `${num(client.uat)} · ${t("master.dash.uat")}` : undefined} />,
    );
  if (dev)
    stats.push(
      <StatCard key="d" onClick={() => go("/dev-tickets")} index={2} tone="violet" label={sup ? t("master.dash.openDev") : t("master.dash.mine")} icon={<Wrench className="size-4" />} loading={dev.loading} value={<CountUp value={sup ? dev.open : dev.mine.length} format={num} />} hint={dev.uat ? `${num(dev.uat)} · ${t("master.dash.uat")}` : undefined} />,
    );
  if (sup) {
    stats.push(
      <StatCard key="o" onClick={() => go("/billing")} index={3} tone="amber" label={t("master.dash.outstanding")} icon={<IndianRupee className="size-4" />} loading={summaryLoading} value={moneyCompact(outstanding)} />,
      <StatCard key="u" onClick={() => go("/settings/users")} index={4} tone="green" label={t("access.stat.active")} icon={<ShieldCheck className="size-4" />} loading={!admins} value={<CountUp value={admins?.filter((a) => a.active).length ?? 0} format={num} />} hint={admins ? `${num(admins.filter((a) => a.role === "superAdmin").length)} · ${t("access.stat.supers")}` : undefined} />,
    );
  } else if (!client && !dev) {
    stats.push(
      <StatCard key="a" index={1} tone="blue" label={t("master.dash.access")} icon={<KeyRound className="size-4" />} value={<CountUp value={Object.values(me.projects).reduce((n, m) => n + m.length, 0)} format={num} />} />,
    );
  }

  return (
    <>
      <PageHeader title={t("master.nav.dashboard")} description={`${t("master.dash.role", { role })} · ${company?.name || t("home.title")}`} />

      <div className={cn("mb-5 grid grid-cols-2 gap-3", stats.length >= 5 ? "lg:grid-cols-5" : stats.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3")}>{stats}</div>

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-4">
          {(client || dev) && (
            <Card className="animate-rise" style={rise(4)}>
              <CardHeader title={t("master.dash.myWork")} subtitle={t("master.dash.myWorkHint")} />
              {(client?.loading || dev?.loading) && !mine.length ? (
                <div className="space-y-2 px-5 pb-5">
                  <Skeleton className="h-9" />
                  <Skeleton className="h-9" />
                </div>
              ) : mine.length === 0 ? (
                <p className="px-5 pb-5 text-sm text-muted">{t("master.dash.myWorkEmpty")}</p>
              ) : (
                <ul className="divide-y divide-border border-t border-border">
                  {mine.slice(0, 6).map((x) => (
                    <li key={x.id}>
                      <Link to={`/${x.kind === "dev" ? "dev" : "client"}-tickets/${x.id}`} className="flex items-center gap-3 px-5 py-2.5 text-sm transition hover:bg-surface-2/60">
                        <span className="w-14 shrink-0 font-mono text-xs text-muted">#{x.number}</span>
                        <span className="min-w-0 flex-1 truncate font-medium">{x.title}</span>
                        <Badge tone={STATUS_TONE[x.status]}>{t(STATUS_KEY[x.status])}</Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          <Card className="animate-rise" style={rise(5)}>
            <CardHeader
              title={t("master.dash.overview")}
              subtitle={t("master.dash.overviewHint")}
              action={
                <Link to="/projects" className="text-xs font-medium text-accent hover:underline">
                  {t("act.viewAll")}
                </Link>
              }
            />
            {projects.length === 0 ? (
              <div className="px-5 pb-5">
                <NoProjects />
              </div>
            ) : (
              <ul className="px-2 pb-2">
                {projects.map((p, i) => (
                  <ProjectRow key={p.id} project={p} index={i} />
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          {sup && (
            <Card className="animate-rise" style={rise(5)}>
              <CardHeader title={t("master.nav.settings")} />
              <div className="space-y-0.5 px-2 pb-2">
                {shortcuts.map((s) => (
                  <Link key={s.to} to={s.to} className="group flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition hover:bg-surface-2/60">
                    <span className="flex size-7 items-center justify-center rounded-md bg-accent/10 text-accent">
                      <s.icon className="size-3.5" />
                    </span>
                    <span className="flex-1 font-medium">{t(s.label)}</span>
                    <ArrowRight className="size-4 text-muted transition group-hover:translate-x-0.5" />
                  </Link>
                ))}
              </div>
            </Card>
          )}

          {/* Kon kay pahto — super admin la sagle roles, itaranna fakt aapla. */}
          <Card className="animate-rise" style={rise(6)}>
            <CardHeader title={t("master.dash.who")} subtitle={t("master.dash.whoHint")} />
            <dl className="space-y-3 px-5 pb-5 text-xs">
              {sup && <WhoRow role={t("access.role.superAdmin")} text={t("master.dash.who.super")} active={sup} />}
              {(sup || isDevRoleName(roleName)) && <WhoRow role="Developer" text={t("master.dash.who.dev")} active={!sup && isDevRoleName(roleName)} />}
              {(sup || !isDevRoleName(roleName)) && (
                <WhoRow role={sup ? t("master.dash.who.otherRoles") : role} text={t("master.dash.who.other")} active={!sup && !isDevRoleName(roleName)} />
              )}
            </dl>
          </Card>
        </div>
      </div>
    </>
  );
}

function WhoRow({ role, text, active }: { role: string; text: string; active: boolean }) {
  return (
    <div className={cn("rounded-lg border px-3 py-2.5", active ? "border-accent/40 bg-accent/5" : "border-border")}>
      <dt className="mb-0.5 flex items-center gap-1.5 font-semibold text-text">
        {role}
        {active && <span className="size-1.5 rounded-full bg-accent" />}
      </dt>
      <dd className="leading-relaxed text-muted">{text}</dd>
    </div>
  );
}
