import { AlertTriangle, CheckCircle2, ChevronRight, Rocket, RefreshCw, Ticket as TicketIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { CEO_BUSY, usageOld, usagePct, usageStale, usageTone, useCeoLastError, useCeoProjects, useCeoTasks, useCeoUsage, type CeoTask, type CeoUsage, type CeoUsageWindow } from "@/api/ceo";
import { PROVIDER_LABEL, useRegOverview } from "@/api/registry";
import type { Ticket } from "@/api/tickets";
import { SarviLogo } from "@/components/BrandLogos";
import { LimitProbeLine } from "@/components/LimitProbeLine";
import { ProjectLogo } from "@/components/ProjectMark";
import { Badge, Skeleton, type Tone } from "@/components/ui/primitives";
import { useSession } from "@/context/session";
import { t, type MsgKey } from "@/i18n";
import { clockIst, clockOrDayIst } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Home's read-only usage lines: 5-hour and weekly with reset time, and when it was last updated. (The full box with Refresh lives on the Sarvi page.) */
function HomeUsage({ usage }: { usage: CeoUsage | null }) {
  if (!usage) return <p className="text-[11px] text-muted">{t("ceo.usage.notReported")}</p>;
  const stale = usageStale(usage);
  const row = (label: MsgKey, w: CeoUsageWindow | null) => {
    const pct = usagePct(w);
    const old = usageOld(w);
    const tone = pct != null && !old ? usageTone(pct) : "ok";
    return (
      <div className="flex items-baseline justify-between gap-2 whitespace-nowrap">
        <span>{t(label)}:</span>
        <span className="min-w-0 truncate text-right">
          {pct != null ? <b className={cn("font-semibold", old ? "text-muted line-through" : tone === "red" ? "text-red-600 dark:text-red-400" : tone === "amber" ? "text-amber-600 dark:text-amber-400" : "text-fg")}>{pct}%</b> : <span>{t("ceo.usage.notReported")}</span>}
          {old ? <span> · {t("ceo.usage.old")}</span> : w?.resetsAt && <span> · {t("ceo.usage.resets", { when: clockOrDayIst(w.resetsAt) })}</span>}
        </span>
      </div>
    );
  };
  return (
    <div className="space-y-1 text-[11px] text-muted">
      {row("ceo.usage.fiveHour", usage.fiveHour)}
      {row("ceo.usage.weekly", usage.sevenDay)}
      {usage.updatedAt ? (
        <p className={stale ? "font-medium text-amber-600 dark:text-amber-400" : undefined}>{t(stale ? "ceo.usage.stale" : "ceo.usage.updated", { when: clockIst(usage.updatedAt) })}</p>
      ) : (
        <p>{t("ceo.usage.neverUpdated")}</p>
      )}
      {stale && <p>{t("ceo.usage.staleNote")}</p>}
      {usage.probeError && !usage.refreshing && <p className="text-amber-600 dark:text-amber-400">{usage.probeError}</p>}
    </div>
  );
}

type Item = { key: string; text: ReactNode };

/** One line of "What needs me today": icon, title, count, up to 3 items, link to the page that fixes it. */
function Row({ icon, title, count, tone, loading, to, items, clear }: { icon: ReactNode; title: string; count: number; tone: Tone; loading?: boolean; to: string; items: Item[]; clear: string }) {
  return (
    <li>
      <Link to={to} className="group flex items-start gap-3 px-3 py-3 transition hover:bg-surface-2/60 sm:px-4">
        <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg", count > 0 ? "bg-accent/10 text-accent" : "bg-surface-2 text-muted")}>{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-sm font-semibold">
            {title}
            {loading ? <Skeleton className="h-5 w-6" /> : <Badge tone={count > 0 ? tone : "neutral"}>{count}</Badge>}
          </span>
          {loading ? (
            <Skeleton className="mt-1.5 h-3.5 w-2/3" />
          ) : count === 0 ? (
            <span className="mt-0.5 flex items-center gap-1 text-xs text-muted">
              <CheckCircle2 className="size-3.5 text-emerald-500" /> {clear}
            </span>
          ) : (
            <ul className="mt-0.5 space-y-0.5 text-xs text-muted">
              {items.slice(0, 3).map((i) => (
                <li key={i.key} className="truncate">
                  {i.text}
                </li>
              ))}
              {items.length > 3 && <li>+{items.length - 3} more</li>}
            </ul>
          )}
        </span>
        <ChevronRight className="mt-1.5 size-4 shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-accent" />
      </Link>
    </li>
  );
}

/** Ticket number + a short title from a Sarvi command ("Dev ticket DEV-000168: Safe deploy…" → DEV-000168 · Safe deploy…). Never the whole description. */
export function taskLabel(task: Pick<CeoTask, "command" | "ticketId">): { number: string | null; title: string } {
  const first = task.command.split("\n")[0].trim();
  const m = first.match(/^Dev ticket\s+(DEV-\d+):\s*(.*)$/i);
  const title = (m?.[2] ?? first).trim();
  return { number: task.ticketId ?? m?.[1] ?? null, title: title.length > 60 ? `${title.slice(0, 57)}…` : title || "Untitled task" };
}

/** The short reason Sarvi wrote when it failed (first line, no "✘"), or what we know when it wrote none. */
function ErrorLine({ task, projectName }: { task: CeoTask; projectName: string }) {
  const session = useSession();
  // A Master-only Sarvi chat: its error line is not read by anyone else (firestore.rules).
  const hidden = task.masterChat && !(session.status === "ready" && session.profile.role === "master");
  const reason = useCeoLastError(task.id, hidden);
  const { number, title } = taskLabel(task);
  const why =
    task.status === "needsProject"
      ? "Needs a project — pick one in Sarvi"
      : hidden
        ? t("core.err.sarviChatMaster" as MsgKey)
      : reason === null
        ? "…"
        : ((reason.split("\n")[0] ?? "").replace(/^[✘✗x]\s*/i, "").trim().slice(0, 110) || "Failed — no reason recorded");
  return (
    <>
      {task.projectId && <ProjectLogo projectId={task.projectId} name={projectName} size="xs" />}{" "}
      <span className="font-mono">{number ?? projectName}</span> · {title} — <span className="text-red-600 dark:text-red-400">{why}</span>
    </>
  );
}

/** Sarvi errors + pending deploys (Sarvi access only — these read Sarvi's own tasks). */
function SarviRows() {
  const tasks = useCeoTasks(200);
  const projects = useCeoProjects();
  const loading = tasks === undefined || tasks === null || projects === undefined || projects === null;
  const list = tasks ?? [];
  const name = (id: string | null) => (id ? (projects?.find((p) => p.id === id)?.name ?? id) : "No project");

  // Same rules as the Sarvi chat list: failed / needs a project = needs attention.
  const errors = list.filter((x) => x.status === "failed" || x.status === "needsProject");
  // Deployed, but the web / APK release is still pending (each task is released on its own).
  const pending = list
    .filter((x) => x.status === "deployed")
    .filter((x) => {
      const p = projects?.find((pr) => pr.id === x.projectId);
      return (!!p?.web && (x.webPending ?? !x.liveAt)) || (!!p?.mobile && (x.apkPending ?? !x.apkAt));
    });
  const byProject = new Map<string, { n: number; id: string | null }>();
  for (const x of pending) byProject.set(name(x.projectId), { n: (byProject.get(name(x.projectId))?.n ?? 0) + 1, id: x.projectId });

  return (
    <>
      <Row
        icon={<AlertTriangle className="size-4" />}
        title="Sarvi errors"
        count={errors.length}
        tone="red"
        loading={loading}
        to="/ceo"
        clear="No failed tasks"
        items={errors.map((x) => ({ key: x.id, text: <ErrorLine task={x} projectName={name(x.projectId)} /> }))}
      />
      <li className="px-3 py-2 text-xs text-muted sm:px-4">
        <LimitProbeLine />
      </li>
      <Row
        icon={<Rocket className="size-4" />}
        title="Pending deploys"
        count={pending.length}
        tone="amber"
        loading={loading}
        to="/ceo"
        clear="Nothing waiting to go live"
        items={[...byProject].map(([p, { n, id }]) => ({
          key: p,
          text: (
            <span className="inline-flex items-center gap-1.5">
              {id && <ProjectLogo projectId={id} name={p} size="xs" />}
              {p} · {n} {n === 1 ? "task" : "tasks"}
            </span>
          ),
        }))}
      />
    </>
  );
}

/** Sarvi right now: running or idle, the task in hand, and the Claude 5-hour / weekly usage with its last update time. */
function SarviStatus() {
  const tasks = useCeoTasks(200);
  const usage = useCeoUsage();
  const loading = tasks === undefined || tasks === null;
  const busy = (tasks ?? []).filter((x) => CEO_BUSY.includes(x.status));
  const waiting = (tasks ?? []).filter((x) => x.status === "waitingLimit");
  const current = busy[0] ?? waiting[0];
  const state = busy.length ? "Running" : waiting.length ? "Waiting for limit reset" : "Idle";
  const tone: Tone = busy.length ? "green" : waiting.length ? "amber" : "neutral";
  const label = current ? taskLabel(current) : null;
  return (
    <Link to="/ceo" className="group mb-6 block rounded-xl border border-border bg-surface/60 p-3 transition hover:bg-surface-2/60 sm:p-4">
      <div className="flex items-center gap-3">
        <SarviLogo className="size-8" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-sm font-semibold">
            Sarvi
            {loading ? <Skeleton className="h-5 w-14" /> : <Badge tone={tone} dot>{state}</Badge>}
          </span>
          <span className="block truncate text-xs text-muted">
            {loading ? "…" : label ? `Now: ${label.number ? `${label.number} · ` : ""}${label.title}${busy.length + waiting.length > 1 ? ` (+${busy.length + waiting.length - 1} more)` : ""}` : "No task running"}
          </span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-accent" />
      </div>
      <div className="mt-3 border-t border-border pt-2">
        <HomeUsage usage={usage ?? null} />
      </div>
    </Link>
  );
}

/** Registry sync errors (needs Project Registry "view"): names each integration that failed, with its error. */
function SyncRow() {
  const { data, isLoading } = useRegOverview();
  const failed = data?.counts.failedSyncs ?? 0;
  const integ = data?.counts.integrationErrors ?? 0;
  const broken = (data?.integrations ?? []).filter((i) => i.status === "error" || i.status === "permissionDenied" || !!i.lastError);
  return (
    <Row
      icon={<RefreshCw className="size-4" />}
      title="Sync errors"
      count={failed + integ}
      tone="red"
      loading={isLoading}
      to="/registry/integrations"
      clear="All integrations are syncing"
      items={[
        ...broken.map((i) => ({
          key: i.provider,
          text: (
            <>
              <b className="font-semibold text-fg">{PROVIDER_LABEL[i.provider] ?? i.provider}</b>:{" "}
              <span className="text-red-600 dark:text-red-400">{(i.lastError ?? (i.status === "permissionDenied" ? "Permission denied" : "Sync failed")).split("\n")[0].slice(0, 110)}</span> · Fix in Integrations
            </>
          ),
        })),
        ...(failed && !broken.length ? [{ key: "f", text: `${failed} failed ${failed === 1 ? "sync" : "syncs"} in the last 7 days · Fix in Integrations` }] : []),
      ]}
    />
  );
}

/** Home → "What needs me today". Each row only appears if the user may see that area. */
export function WhatNeedsMe({ sarvi, canRegistry, uat, uatLoading }: { sarvi: boolean;canRegistry: boolean; uat: Ticket[] | null; uatLoading: boolean }) {
  return (
    <>
      {sarvi && <SarviStatus />}
      <section className="mb-6">
        <h2 className="mb-2 text-sm font-semibold">What needs me today</h2>
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface/60">
          {sarvi && <SarviRows />}
          {uat && (
            <Row
              icon={<TicketIcon className="size-4" />}
              title="UAT + Ready for Approval tickets"
              count={uat.length}
              tone="blue"
              loading={uatLoading}
              to={uat[0] ? `/${uat[0].kind}-tickets/${uat[0].id}` : "/dev-tickets"}
              clear="No tickets waiting for your check"
              items={uat.map((x) => ({ key: x.id, text: `#${x.number} · ${x.title}` }))}
            />
          )}
          {canRegistry && <SyncRow />}
        </ul>
      </section>
    </>
  );
}
