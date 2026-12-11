import { createContext, useContext, useState, type ReactNode } from "react";

/**
 * Page cha title shell chya header madhe. Shell `TitleSlotProvider` deto ani header madhe
 * `<HeaderTitle>` thevto; `PageHeader` aapla title/description tithe (portal) pathavto.
 * Page ne title dila nahi tar `fallback` (menu che naav) disto.
 */
const SlotCtx = createContext<HTMLElement | null>(null);
const SetSlotCtx = createContext<((el: HTMLElement | null) => void) | null>(null);

export function TitleSlotProvider({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  return (
    <SetSlotCtx.Provider value={setSlot}>
      <SlotCtx.Provider value={slot}>{children}</SlotCtx.Provider>
    </SetSlotCtx.Provider>
  );
}

/** Header madhla title slot — page cha title nasel tar `fallback`. */
export function HeaderTitle({ fallback, sub }: { fallback: ReactNode; sub?: ReactNode }) {
  const setSlot = useContext(SetSlotCtx);
  return (
    <div className="min-w-0 flex-1">
      <div ref={setSlot ?? undefined} className="peer min-w-0" />
      <div className="hidden min-w-0 peer-empty:block">
        <h1 className="truncate text-[15px] leading-tight font-semibold tracking-tight">{fallback}</h1>
        {sub && <p className="mt-0.5 hidden truncate text-xs leading-tight text-muted sm:block">{sub}</p>}
      </div>
    </div>
  );
}

export const useTitleSlot = () => useContext(SlotCtx);

/** Saglyat lamb jamnara menu (`/registry/projects/abc` → `/registry/projects`). */
export function matchNav<T extends { to: string }>(items: T[], path: string): T | undefined {
  const clean = path.replace(/\/+$/, "") || "/";
  return items.filter((n) => (n.to === "/" ? clean === "/" : clean === n.to || clean.startsWith(n.to + "/"))).sort((a, b) => b.to.length - a.to.length)[0];
}
