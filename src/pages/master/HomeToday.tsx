import { AlertTriangle, CheckCircle2, ChevronRight, Rocket, RefreshCw, Ticket as TicketIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { useCeoProjects, useCeoTasks } from "@/api/ceo";
import { useRegOverview } from "@/api/registry";
import type { Ticket } from "@/api/tickets";
import { LimitProbeLine } from "@/components/LimitProbeLine";
import { Badge, Skeleton, type Tone } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

/** One line of "What needs me today": icon, title, count, up to 3 items, link to the page that fixes it. */
function Row({ icon, title, count, tone, loading, to, items, clear }: { icon: ReactNode; title: string; count: number; tone: Tone; loading?: boolean; to: string; items: { key: string; text: string }[]; clear: string }) {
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

/** Sarvi errors + pending deploys (super admin only — these read Sarvi's own tasks). */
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
  const byProject = new Map<string, number>();
  for (const x of pending) byProject.set(name(x.projectId), (byProject.get(name(x.projectId)) ?? 0) + 1);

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
        items={errors.map((x) => ({ key: x.id, text: `${name(x.projectId)} · ${x.command}` }))}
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
        items={[...byProject].map(([p, n]) => ({ key: p, text: `${p} · ${n} ${n === 1 ? "task" : "tasks"}` }))}
      />
    </>
  );
}

/** Registry sync errors (needs Project Registry "view"). */
function SyncRow() {
  const { data, isLoading } = useRegOverview();
  const failed = data?.counts.failedSyncs ?? 0;
  const integ = data?.counts.integrationErrors ?? 0;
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
        ...(failed ? [{ key: "f", text: `${failed} failed ${failed === 1 ? "sync" : "syncs"} in the last 7 days` }] : []),
        ...(integ ? [{ key: "i", text: `${integ} ${integ === 1 ? "integration needs" : "integrations need"} attention` }] : []),
      ]}
    />
  );
}

/** Home → "What needs me today". Each row only appears if the user may see that area. */
export function WhatNeedsMe({ isSuper, canRegistry, uat, uatLoading }: { isSuper: boolean; canRegistry: boolean; uat: Ticket[] | null; uatLoading: boolean }) {
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold">What needs me today</h2>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface/60">
        {isSuper && <SarviRows />}
        {uat && (
          <Row
            icon={<TicketIcon className="size-4" />}
            title="UAT tickets"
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
  );
}
