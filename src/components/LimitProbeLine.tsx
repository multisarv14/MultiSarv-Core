import { useCeoLimitProbe } from "@/api/ceo";
import { t } from "@/i18n";
import { clockIst, dateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * DEV-000178: last try of the 30-minute limit check (a real small Claude job run while tickets wait for the limit)
 * and its result. Shown on the Sarvi page (usage box) and on Home. Nothing is shown before the first try.
 */
export function LimitProbeLine({ className }: { className?: string }) {
  const p = useCeoLimitProbe();
  if (!p || (!p.lastTryAt && !p.running)) return null;
  const result = p.running ? t("ceo.limitProbe.running") : t(p.result === "ok" ? "ceo.limitProbe.ok" : p.result === "limit" ? "ceo.limitProbe.limit" : "ceo.limitProbe.error");
  return (
    <p className={cn(p.result === "ok" ? undefined : "text-amber-600 dark:text-amber-400", className)} title={p.message ?? (p.lastTryAt ? dateTime(p.lastTryAt) : undefined)}>
      {t("ceo.limitProbe.line", { result, when: p.lastTryAt ? clockIst(p.lastTryAt) : "—" })}
    </p>
  );
}
