import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { refreshCeoUsage, usageOld, usagePct, usageStale, usageTone, type CeoUsage, type CeoUsageWindow, type useCeoClaude } from "@/api/ceo";
import { t, type MsgKey } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { clockIst, clockOrDayIst, dateTime } from "@/lib/format";

/** Colour of a usage percentage: normal under 70%, amber from 70%, red from 90%. */
const USAGE_TONE_CLASS = { ok: "text-fg", amber: "text-amber-600 dark:text-amber-400", red: "text-red-600 dark:text-red-400" } as const;

/** Claude plan usage — always both windows: "5-hour: 99% · resets 10:10 pm". Same wording as the Flutter app. Used on Sarvi and on Home. */
export function UsageRows({ usage, claude, detailed }: { usage: CeoUsage | null; claude?: ReturnType<typeof useCeoClaude>; detailed?: boolean }) {
  const row = (label: MsgKey, w: CeoUsageWindow | null | undefined) => {
    const pct = usagePct(w);
    // The reset time already passed → the percentage belongs to a finished window, so mark it as an old reading.
    const old = usageOld(w);
    return (
      <div className="flex items-baseline justify-between gap-2 whitespace-nowrap">
        <span>{t(label)}:</span>
        <span className="min-w-0 truncate text-right">
          {pct != null ? <b className={old ? "font-semibold text-muted line-through" : `font-semibold ${USAGE_TONE_CLASS[usageTone(pct)]}`}>{pct}%</b> : <span>{t("ceo.usage.notReported")}</span>}
          {old ? (
            <span title={dateTime(w!.resetsAt)}> · {t("ceo.usage.old")}</span>
          ) : (
            w?.resetsAt && <span title={dateTime(w.resetsAt)}> · {t("ceo.usage.resets", { when: clockOrDayIst(w.resetsAt) })}</span>
          )}
        </span>
      </div>
    );
  };
  const [asking, setAsking] = useState(false);
  const busy = asking || !!usage?.refreshing;
  // Refresh: the backend starts a probe job; the box updates by itself when the new reading is saved.
  const refresh = () => {
    setAsking(true);
    refreshCeoUsage()
      .catch((err) => toast.error(t("ceo.usage.refreshFailed", { why: errorMessage(err) })))
      .finally(() => setAsking(false));
  };
  const refreshButton = (
    <button type="button" onClick={refresh} disabled={busy} className="inline-flex items-center gap-1 rounded px-1 text-[11px] font-medium text-fg disabled:opacity-60">
      <RefreshCw size={11} className={busy ? "animate-spin" : undefined} />
      {t(busy ? "ceo.usage.refreshing" : "ceo.usage.refresh")}
    </button>
  );
  if (!usage)
    return (
      <div className="space-y-1 text-[11px] text-muted">
        <p>{t("ceo.usage.notReported")}</p>
        {refreshButton}
      </div>
    );
  const stale = usageStale(usage);
  return (
    <div className="space-y-1 text-[11px] text-muted">
      {detailed && (
        <div className="flex items-baseline justify-between gap-2">
          <span>{t("ceo.usage.account")}</span>
          {/* Claude does not report an account name; show only what we really know (type + last 4 of the saved key). */}
          <span className="min-w-0 truncate text-right">
            {claude?.hasKey ? `${t(claude.kind === "subscription" ? "ceo.claude.kindSubscription" : "ceo.claude.kindApiKey")} …${claude.last4}` : t("ceo.usage.accountNone")}
          </span>
        </div>
      )}
      {row("ceo.usage.fiveHour", usage.fiveHour)}
      {row("ceo.usage.weekly", usage.sevenDay)}
      {usage.updatedAt ? (
        <p className={stale ? "font-medium text-amber-600 dark:text-amber-400" : undefined} title={dateTime(usage.updatedAt)}>
          {t(stale ? "ceo.usage.stale" : "ceo.usage.updated", { when: clockIst(usage.updatedAt) })}
        </p>
      ) : (
        <p>{t("ceo.usage.neverUpdated")}</p>
      )}
      {usage.probeError && !usage.refreshing && <p className="text-red-600 dark:text-red-400">{usage.probeError}</p>}
      {refreshButton}
      {(stale || detailed) && <p>{t("ceo.usage.staleNote")}</p>}
      {detailed && <p>{t("ceo.usage.separate")}</p>}
    </div>
  );
}
