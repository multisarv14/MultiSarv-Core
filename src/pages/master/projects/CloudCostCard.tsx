import { CircleDollarSign, CreditCard, Pause, Play } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { runCloudAction, useCloudCost, useCloudScan, useRefreshCloudCost, type CloudAction } from "@/api/cloudCost";
import { Modal } from "@/components/ui/overlay";
import { Badge, Button, Card, CardHeader, Input, Label, Skeleton } from "@/components/ui/primitives";
import type { ProjectDef } from "@/config/projects";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { dateTime } from "@/lib/format";

const ICON = { pause: Pause, resume: Play, billingDisable: CreditCard, billingEnable: CreditCard };
const DANGER: CloudAction[] = ["pause", "billingDisable"];

function Lines({ items }: { items: string[] }) {
  return (
    <ul className="max-h-40 list-disc overflow-y-auto pl-5 text-xs break-words text-muted">
      {items.map((x, i) => (
        <li key={i}>{x}</li>
      ))}
    </ul>
  );
}

/** Warning, what will happen, type the project name. Stays open with the server's reasons when it did not fully work. */
function ActionModal({ project, action, warnings, onClose }: { project: ProjectDef; action: CloudAction; warnings: string[]; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ title: string; detail: string[] } | null>(null);
  const scan = useCloudScan(project.id, action === "pause");
  const refresh = useRefreshCloudCost();
  const label = t(`cloud.${action}`);
  // Pause needs a complete list first: the server refuses a partial one.
  const scanBlocks = action === "pause" && (scan.isLoading || !!scan.error || !!scan.data?.error);

  const run = async () => {
    setBusy(true);
    setFailure(null);
    try {
      const out = await runCloudAction(action, project.id, typed);
      if (out.result === "success") {
        toast.success(`${label}: ${t("cloud.result.success")}`, { description: out.detail.join(" · ") || undefined });
        onClose();
      } else setFailure({ title: t(`cloud.result.${out.result}`), detail: out.detail });
    } catch (err) {
      setFailure({ title: t("cloud.result.failed"), detail: [errorMessage(err)] });
    } finally {
      setBusy(false);
      void refresh();
    }
  };

  return (
    <Modal
      open
      onClose={busy ? () => {} : onClose}
      title={label}
      description={project.name}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {failure ? t("act.close") : t("act.cancel")}
          </Button>
          {!scanBlocks && typed.trim() === project.name.trim() && (
            <Button variant={DANGER.includes(action) ? "danger" : "primary"} loading={busy} onClick={run}>
              {label}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-3">
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm leading-relaxed">{t(`cloud.${action}.warn`)}</p>
        {warnings.map((w) => (
          <p key={w} className="text-sm font-medium text-rose-600 dark:text-rose-400">
            {w}
          </p>
        ))}
        {action === "pause" &&
          (scan.isLoading ? (
            <p className="text-sm text-muted">{t("cloud.scanning")}</p>
          ) : scan.error || scan.data?.error ? (
            <p className="text-sm break-words text-rose-500">{scan.data?.error ?? errorMessage(scan.error)}</p>
          ) : (
            <div>
              <p className="text-sm font-semibold">{t("cloud.scan")}</p>
              {scan.data?.resources.length ? <Lines items={scan.data.resources} /> : <p className="text-xs text-muted">{t("cloud.scanNone")}</p>}
              <Lines items={scan.data?.skipped ?? []} />
            </div>
          ))}
        <div>
          <Label>{t("cloud.typeName", { name: project.name })}</Label>
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} disabled={busy} autoComplete="off" />
        </div>
        {failure && (
          <div className="rounded-lg border border-rose-500/40 p-3">
            <p className="text-sm font-semibold text-rose-500">{failure.title}</p>
            <Lines items={failure.detail} />
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Super admin only (the page hides it from others, and the server refuses them). */
export function CloudCostCard({ project }: { project: ProjectDef }) {
  const { data, error, isLoading } = useCloudCost(project.id);
  const [action, setAction] = useState<CloudAction | null>(null);

  const actions: CloudAction[] = [];
  if (data && !data.busy) {
    // With billing off nothing runs and the resource APIs refuse, so only billing is offered.
    if (data.billing.enabled !== false) actions.push(data.paused.length ? "resume" : "pause");
    if (data.billing.enabled === true) actions.push("billingDisable");
    else if (data.billing.enabled === false && data.canEnableBilling) actions.push("billingEnable");
  }
  const warnings = data ? [...(data.shared.length ? [t("cloud.shared", { names: data.shared.join(", ") })] : []), ...(data.hostsCoreWeb ? [t("cloud.coreWeb")] : [])] : [];

  return (
    <Card className="animate-rise">
      <CardHeader
        title={
          <span className="inline-flex items-center gap-2">
            <CircleDollarSign className="size-4" /> {t("cloud.title")}
          </span>
        }
        subtitle={data ? t("cloud.project", { id: data.gcpProjectId }) : undefined}
      />
      <div className="space-y-3 px-5 pb-5">
        {isLoading && <Skeleton className="h-16 w-full" />}
        {error && <p className="text-sm text-rose-500">{errorMessage(error)}</p>}
        {data && (
          <>
            {warnings.map((w) => (
              <p key={w} className="text-xs text-amber-600 dark:text-amber-400">
                {w}
              </p>
            ))}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
              <span className="inline-flex items-center gap-2">
                {t("cloud.resources")}
                <Badge tone={data.paused.length ? "amber" : "neutral"}>{data.paused.length ? t("cloud.paused", { n: data.paused.length }) : t("cloud.running")}</Badge>
              </span>
              <span className="inline-flex items-center gap-2">
                {t("cloud.billing")}
                <Badge tone={data.billing.enabled ? "green" : data.billing.enabled === false ? "red" : "amber"}>
                  {t(data.billing.enabled ? "cloud.billing.on" : data.billing.enabled === false ? "cloud.billing.off" : "cloud.billing.unknown")}
                </Badge>
              </span>
            </div>
            {data.billing.error && <p className="text-xs break-words text-rose-500">{data.billing.error}</p>}
            {data.billing.enabled === false && !data.canEnableBilling && <p className="text-xs text-muted">{t("cloud.billing.noSaved")}</p>}
            <Lines items={data.paused} />
            {data.busy ? (
              <p className="text-sm text-muted">{t("cloud.busy")}</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {actions.map((a) => {
                  const Icon = ICON[a];
                  return (
                    <Button key={a} icon={<Icon className="size-3.5" />} onClick={() => setAction(a)}>
                      {t(`cloud.${a}`)}
                    </Button>
                  );
                })}
              </div>
            )}
            <div>
              <p className="text-sm font-semibold">{t("cloud.log")}</p>
              {data.log.length ? (
                <ul className="max-h-60 divide-y divide-border overflow-y-auto">
                  {data.log.map((e) => (
                    <li key={e.id} className="py-2 text-xs">
                      <p>
                        <span className="font-medium">{t(`cloud.${e.action}`)}</span> · {e.project} · {t(`cloud.result.${e.result}` as "cloud.result.success")}
                      </p>
                      <p className="text-muted">
                        {e.who}
                        {e.at ? ` · ${dateTime(new Date(e.at))}` : ""}
                      </p>
                      {e.detail.length > 0 && <Lines items={e.detail} />}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted">{t("cloud.logEmpty")}</p>
              )}
            </div>
          </>
        )}
      </div>
      {action && <ActionModal project={project} action={action} warnings={warnings} onClose={() => setAction(null)} />}
    </Card>
  );
}
