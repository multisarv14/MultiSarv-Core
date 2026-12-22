import { ChevronRight, RefreshCw } from "lucide-react";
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
  // Collapsed by default: only the "Claude usage" title shows; a click opens the details.
  const [open, setOpen] = useState(false);
  return (
    <div className={cn("text-[11px] leading-none text-muted", className)}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-1 rounded py-0.5 text-left font-semibold text-fg hover:text-accent">
        <ChevronRight className={cn("size-3 shrink-0 transition-transform", open && "rotate-90")} />
        {t("ceo.usage.title")}
        {stale && <span className="size-1.5 rounded-full bg-amber-500" aria-hidden />}
      </button>
      {open && (
        <div className="mt-1.5 space-y-1.5 pl-4" title={detail}>
          <div className="flex items-center gap-x-2 overflow-hidden">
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
          {detail.split("\n").map((line) => (
            <p key={line} className="leading-snug">
              {line}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
