import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { refreshCeoUsage, useCeoUsage, usageOld, usagePct, usageStale, usageTone, type CeoUsageWindow } from "@/api/ceo";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { clockIst, clockOrDayIst, dateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const TONE = { ok: "text-fg", amber: "text-amber-600 dark:text-amber-400", red: "text-red-600 dark:text-red-400" } as const;

/**
 * Claude usage as ONE small line (Sarvi page and Tickets pages): "Claude 5-hour 42% · Weekly 18% · ↻".
 * The full detail (reset times, stale note) is in the tooltip. The usage is one Claude account for every project, so it
 * does not change with the project filter. Same wording as the Flutter line.
 */
export function UsageLine({ className }: { className?: string }) {
  const usage = useCeoUsage();
  const [asking, setAsking] = useState(false);
  const busy = asking || !!usage?.refreshing;
  const stale = !!usage && usageStale(usage);
  const part = (label: string, w: CeoUsageWindow | null | undefined) => {
    const pct = usagePct(w);
    const old = usageOld(w);
    return (
      <span className="whitespace-nowrap">
        {label}{" "}
        {pct != null ? <b className={old ? "font-semibold text-muted line-through" : cn("font-semibold", TONE[usageTone(pct)])}>{pct}%</b> : <span>{t("ceo.usage.notReported")}</span>}
      </span>
    );
  };
  const detail = usage
    ? [
        `${t("ceo.usage.fiveHour")}: ${usagePct(usage.fiveHour) ?? t("ceo.usage.notReported")}${usage.fiveHour?.resetsAt ? ` · ${t("ceo.usage.resets", { when: clockOrDayIst(usage.fiveHour.resetsAt) })}` : ""}`,
        `${t("ceo.usage.weekly")}: ${usagePct(usage.sevenDay) ?? t("ceo.usage.notReported")}${usage.sevenDay?.resetsAt ? ` · ${t("ceo.usage.resets", { when: clockOrDayIst(usage.sevenDay.resetsAt) })}` : ""}`,
        usage.updatedAt ? `${t(stale ? "ceo.usage.stale" : "ceo.usage.updated", { when: clockIst(usage.updatedAt) })} (${dateTime(usage.updatedAt)})` : t("ceo.usage.neverUpdated"),
        stale ? t("ceo.usage.staleNote") : "",
      ]
        .filter(Boolean)
        .join("\n")
    : t("ceo.usage.notReported");
  const refresh = () => {
    setAsking(true);
    refreshCeoUsage()
      .catch((err) => toast.error(t("ceo.usage.refreshFailed", { why: errorMessage(err) })))
      .finally(() => setAsking(false));
  };
  return (
    <div className={cn("flex items-center gap-x-2 overflow-hidden text-[11px] leading-none text-muted", className)} title={detail}>
      <span className="font-semibold text-fg">Claude</span>
      {usage ? (
        <>
          {part(t("ceo.usage.fiveHour"), usage.fiveHour)}
          <span aria-hidden>·</span>
          {part(t("ceo.usage.weekly"), usage.sevenDay)}
          {stale && <span className="font-medium whitespace-nowrap text-amber-600 dark:text-amber-400">· {t("ceo.usage.staleShort")}</span>}
        </>
      ) : (
        <span>{t("ceo.usage.notReported")}</span>
      )}
      <button type="button" onClick={refresh} disabled={busy} title={t("ceo.usage.refreshTip")} aria-label={t("ceo.usage.refresh")} className="ml-auto shrink-0 rounded p-0.5 hover:text-fg disabled:opacity-60">
        <RefreshCw size={11} className={busy ? "animate-spin" : undefined} />
      </button>
    </div>
  );
}
