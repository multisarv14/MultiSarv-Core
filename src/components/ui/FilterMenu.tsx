import { SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { t } from "@/i18n";
import { cn } from "@/lib/utils";

import { Button } from "./primitives";

/**
 * One "Filter" button for every list page (search stays beside it, never in the panel).
 * It opens a solid panel with ALL filters, shows how many are active, and has "Clear".
 * `active` = number of filters that are on; `onReset` clears them all (not the search text).
 */
export function FilterMenu({ active, onReset, children, className }: { active: number; onReset?: () => void; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div ref={box} className={cn("relative ml-auto shrink-0", className)}>
      <Button icon={<SlidersHorizontal className="size-4" />} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((o) => !o)} className={cn(active > 0 && "border-accent/50 text-accent")}>
        {t("word.filters")}
        {active > 0 && <span className="rounded-full bg-accent px-1.5 text-[10px] text-accent-fg tabular">{active}</span>}
      </Button>
      {open && (
        <div role="dialog" aria-label={t("word.filters")} className="animate-pop absolute right-0 z-40 mt-1.5 max-h-[70dvh] w-[min(20rem,calc(100vw-2rem))] space-y-3 overflow-y-auto rounded-xl border border-border bg-surface p-3 shadow-pop">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">{t("word.filters")}</p>
            {onReset && (
              <button type="button" disabled={active === 0} className="text-xs font-medium text-accent hover:underline disabled:cursor-default disabled:text-muted disabled:no-underline" onClick={onReset}>
                {t("act.clear")}
              </button>
            )}
          </div>
          {children}
        </div>
      )}
    </div>
  );
}

/** A labelled field inside the filter panel. */
export function FilterField({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">{label}</p>
      {children}
    </div>
  );
}
