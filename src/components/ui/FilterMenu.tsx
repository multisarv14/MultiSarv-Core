import { SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { t } from "@/i18n";
import { cn } from "@/lib/utils";

import { Button } from "./primitives";

/**
 * ONE "Filter" button for every list page (DEV-000166), at the far right of the toolbar next to the search box. The panel
 * holds all filters, shows how many are active and always has "Clear".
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
      <Button icon={<SlidersHorizontal className="size-4" />} aria-expanded={open} onClick={() => setOpen((o) => !o)} className={cn(active > 0 && "border-accent/50 text-accent")}>
        {t("word.filters")}
        {active > 0 && <span className="rounded-full bg-accent px-1.5 text-[10px] text-accent-fg tabular">{active}</span>}
      </Button>
      {open && (
        <div className="animate-pop absolute right-0 z-30 mt-1.5 max-h-[70vh] w-72 max-w-[calc(100vw-2rem)] space-y-2.5 overflow-y-auto rounded-xl border border-border bg-surface p-3 shadow-pop">
          {children}
          {onReset && (
            <button type="button" disabled={active === 0} className="text-xs font-medium text-accent hover:underline disabled:cursor-default disabled:text-muted disabled:no-underline" onClick={onReset}>
              {t("act.clear")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
