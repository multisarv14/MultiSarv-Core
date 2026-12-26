import { ChevronDown } from "lucide-react";
import { useState } from "react";

import { MAIN_PICKS, MORE_PICKS, type TicketPick } from "@/api/tickets";
import { cn } from "@/lib/utils";

import { pickLabel } from "./shared";

/**
 * Own colour of each list button — the same on the phone (`TicketPick.color` in ticket_repository.dart):
 * Open sky, Working blue, Waiting for you violet, Pending orange, Live green, More (and its Closed / Discarded / Hold) gray.
 */
const COLOR: Record<TicketPick | "more", { on: string; off: string }> = {
  open: { on: "border-[#0284C7] bg-[#0284C7] text-white", off: "border-[#0284C7]" },
  working: { on: "border-[#2563EB] bg-[#2563EB] text-white", off: "border-[#2563EB]" },
  waiting: { on: "border-[#7C3AED] bg-[#7C3AED] text-white", off: "border-[#7C3AED]" },
  pending: { on: "border-[#EA580C] bg-[#EA580C] text-white", off: "border-[#EA580C]" },
  live: { on: "border-[#16A34A] bg-[#16A34A] text-white", off: "border-[#16A34A]" },
  more: { on: "border-[#475569] bg-[#475569] text-white", off: "border-[#475569]" },
  closed: { on: "border-[#475569] bg-[#475569] text-white", off: "border-[#475569]" },
  discarded: { on: "border-[#475569] bg-[#475569] text-white", off: "border-[#475569]" },
  hold: { on: "border-[#475569] bg-[#475569] text-white", off: "border-[#475569]" },
};

/** A real button: rounded, bordered, readable. Selected = solid colour + white text; others = light neutral + dark text. */
const button = (p: TicketPick | "more", selected: boolean) =>
  cn(
    "inline-flex items-center gap-1 rounded-lg border px-3 py-1 text-xs font-semibold whitespace-nowrap transition",
    selected ? COLOR[p].on : cn("bg-surface-2 text-text hover:bg-border", COLOR[p].off),
  );

/**
 * The list buttons shared by the Sarvi page and the Tickets pages: Open, Working, Waiting for you, Review, Live and More.
 * More (with a down arrow and its count) opens a second row of the same buttons: Closed, Discarded and Hold.
 */
export function PickTabs({ value, counts, onChange }: { value: TicketPick; counts: Record<TicketPick, number>; onChange: (p: TicketPick) => void }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreActive = MORE_PICKS.includes(value);
  const moreShown = moreOpen || moreActive;
  const moreTotal = MORE_PICKS.reduce((n, p) => n + counts[p], 0);
  return (
    <div className="mb-2 space-y-1.5">
      <div role="tablist" className="flex flex-wrap gap-1.5">
        {MAIN_PICKS.map((p) => (
          <button key={p} type="button" role="tab" aria-selected={value === p} onClick={() => onChange(p)} className={button(p, value === p)}>
            {pickLabel(p)} <span className="tabular-nums">{counts[p]}</span>
          </button>
        ))}
        <button type="button" aria-expanded={moreShown} onClick={() => {
            if (moreActive) return setMoreOpen((o) => !o);
            // More must list its own tickets: switch to the first More button that has tickets (else Closed).
            setMoreOpen(true);
            onChange(MORE_PICKS.find((p) => counts[p] > 0) ?? "closed");
          }} className={button("more", moreActive)}>
          {pickLabel("more")} <span className="tabular-nums">{moreTotal}</span>
          <ChevronDown className={cn("size-3.5 transition", moreShown && "rotate-180")} aria-hidden />
        </button>
      </div>
      {moreShown && (
        <div role="tablist" className="flex flex-wrap gap-1.5">
          {MORE_PICKS.map((p) => (
            <button key={p} type="button" role="tab" aria-selected={value === p} onClick={() => onChange(p)} className={button(p, value === p)}>
              {pickLabel(p)} <span className="tabular-nums">{counts[p]}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
