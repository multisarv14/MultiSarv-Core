import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from "react";

/**
 * Page cha title ani buttons shell chya header madhe. Shell `TitleSlotProvider` deto ani header
 * madhe `<HeaderTitle>` thevto; `PageHeader` aapla title/description ani actions tithe (portal)
 * pathavto. Page ne title dila nahi tar `fallback` (menu che naav) disto.
 */
interface Slots {
  title: HTMLElement | null;
  actions: HTMLElement | null;
}
const SlotCtx = createContext<Slots>({ title: null, actions: null });
const SetSlotCtx = createContext<{ title: (el: HTMLElement | null) => void; actions: (el: HTMLElement | null) => void } | null>(null);

export function TitleSlotProvider({ children }: { children: ReactNode }) {
  const [title, setTitle] = useState<HTMLElement | null>(null);
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const [setters] = useState(() => ({ title: setTitle, actions: setActions }));
  return (
    <SetSlotCtx.Provider value={setters}>
      <SlotCtx.Provider value={{ title, actions }}>{children}</SlotCtx.Provider>
    </SetSlotCtx.Provider>
  );
}

/** Header madhla title slot (page cha title nasel tar `fallback`) ani tyacha ujvikadcha actions slot. */
export function HeaderTitle({ fallback, sub }: { fallback: ReactNode; sub?: ReactNode }) {
  const set = useContext(SetSlotCtx);
  return (
    <>
      <div className="min-w-0 flex-1">
        <div ref={set?.title} className="peer min-w-0" />
        <div className="hidden min-w-0 peer-empty:block">
          <h1 className="truncate text-[15px] leading-tight font-semibold tracking-tight">{fallback}</h1>
          {sub && <p className="mt-0.5 hidden truncate text-xs leading-tight text-muted sm:block">{sub}</p>}
        </div>
      </div>
      <div ref={set?.actions} className="hidden max-w-[65%] shrink-0 items-center gap-2 empty:hidden lg:flex" />
    </>
  );
}

export const useTitleSlot = () => useContext(SlotCtx);

const WIDE = "(min-width: 1024px)";
/** lg (laptop) ani motha screen — tithe page che buttons header madhe; mobile var page var. */
export function useWide() {
  return useSyncExternalStore(
    (cb) => {
      const m = matchMedia(WIDE);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => matchMedia(WIDE).matches,
    () => true,
  );
}

/** Saglyat lamb jamnara menu (`/registry/projects/abc` → `/registry/projects`). */
export function matchNav<T extends { to: string }>(items: T[], path: string): T | undefined {
  const clean = path.replace(/\/+$/, "") || "/";
  return items
    .filter((n) => (n.to === "/" ? clean === "/" : clean === n.to || clean.startsWith(n.to + "/")))
    .sort((a, b) => b.to.length - a.to.length)[0];
}
