import { SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { t } from "@/i18n";
import { cn } from "@/lib/utils";

import { Button } from "./primitives";

/** "Filters" button — dropdowns ekach chhotya panel madhe (page var jaga vachte). `active` = lagu filters. */
export function FilterMenu({ active, onReset, children }: { active: number; onReset?: () => void; children: ReactNode }) {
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
    <div ref={box} className="relative">
      <Button icon={<SlidersHorizontal className="size-4" />} aria-expanded={open} onClick={() => setOpen((o) => !o)} className={cn(active > 0 && "border-accent/50 text-accent")}>
        {t("word.filters")}
        {active > 0 && <span className="rounded-full bg-accent px-1.5 text-[10px] text-accent-fg tabular">{active}</span>}
      </Button>
      {open && (
        <div className="animate-pop absolute right-0 z-30 mt-1.5 w-72 space-y-2.5 rounded-xl border border-border bg-surface p-3 shadow-pop">
          {children}
          {onReset && active > 0 && (
            <button type="button" className="text-xs font-medium text-accent hover:underline" onClick={onReset}>
              {t("act.clear")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
