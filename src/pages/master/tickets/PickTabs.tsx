import { useState } from "react";

import { MAIN_PICKS, MORE_PICKS, type TicketPick } from "@/api/tickets";
import { cn } from "@/lib/utils";

import { pickLabel } from "./shared";

/**
 * The list buttons shared by the Sarvi page and the Tickets pages: Working, Needs me, Live and More.
 * More opens a second row (on tap) with Closed, Discarded and Hold and their counts. Same names on mobile.
 */
export function PickTabs({ value, counts, onChange }: { value: TicketPick; counts: Record<TicketPick, number>; onChange: (p: TicketPick) => void }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreActive = MORE_PICKS.includes(value);
  const moreTotal = MORE_PICKS.reduce((n, p) => n + counts[p], 0);
  const chip = (on: boolean) =>
    cn("rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap transition", on ? "bg-accent/10 text-accent" : "text-muted hover:text-fg");
  return (
    <div className="mb-1 space-y-1">
      <div role="tablist" className="flex flex-wrap gap-1">
        {MAIN_PICKS.map((p) => (
          <button key={p} type="button" role="tab" aria-selected={value === p} onClick={() => onChange(p)} className={chip(value === p)}>
            {pickLabel(p)} <span className="tabular-nums">{counts[p]}</span>
          </button>
        ))}
        <button type="button" aria-expanded={moreOpen || moreActive} onClick={() => setMoreOpen((o) => !o)} className={chip(moreActive)}>
          {pickLabel("more")} <span className="tabular-nums">{moreTotal}</span>
        </button>
      </div>
      {(moreOpen || moreActive) && (
        <div role="tablist" className="flex flex-wrap gap-1 pl-2">
          {MORE_PICKS.map((p) => (
            <button key={p} type="button" role="tab" aria-selected={value === p} onClick={() => onChange(p)} className={chip(value === p)}>
              {pickLabel(p)} <span className="tabular-nums">{counts[p]}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
