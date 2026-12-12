import { useSyncExternalStore } from "react";

/**
 * Messaging dock ani header cha button yanchyat chhota store (dock vegla lazy chunk ahe — button
 * pahilya load madhe halka rahava). `open` = list ughadi; `unread` = dock pathavto.
 */
interface DockState {
  open: boolean;
  unread: number;
}
let state: DockState = { open: false, unread: 0 };
const subs = new Set<() => void>();

export const dockState = () => state;
export function setDock(patch: Partial<DockState>) {
  const next = { ...state, ...patch };
  if (next.open === state.open && next.unread === state.unread) return;
  state = next;
  subs.forEach((f) => f());
}
export const toggleDock = () => setDock({ open: !state.open });
export function useDock() {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => state,
  );
}
