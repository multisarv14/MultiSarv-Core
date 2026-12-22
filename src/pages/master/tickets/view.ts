import { PICK_TABS, TICKET_PICKS, byDeployNumber, firstPick, isSarviPerson, pickOfTab, tabOfTicket, type Ticket, type TicketKind, type TicketPick, type TicketPriority } from "@/api/tickets";

import { sortTickets, type SortKey } from "./sort";

/** List filters + sort. Saved per ticket kind so the list and the ticket page (Next / Previous) share one order. */
export interface TicketView {
  /** The button (same as the Sarvi page). "" = not chosen yet: the first button that has tickets is used. */
  status: TicketPick | "";
  project: string;
  assignee: string;
  priority: "all" | TicketPriority;
  who: "all" | "mine" | "raisedByMe" | "unassigned";
  sort: SortKey;
  dir: "asc" | "desc";
}

export const DEFAULT_VIEW: TicketView = { status: "", project: "", assignee: "", priority: "all", who: "all", sort: "updated", dir: "desc" };

const key = (kind: TicketKind) => `core.tickets.view.${kind}`;

export function loadView(kind: TicketKind): TicketView {
  try {
    const v = { ...DEFAULT_VIEW, ...JSON.parse(localStorage.getItem(key(kind)) ?? "{}") } as TicketView;
    // An old saved choice ("all", "open"...) falls back to automatic.
    return v.status === "" || TICKET_PICKS.includes(v.status) ? v : { ...v, status: DEFAULT_VIEW.status };
  } catch {
    return DEFAULT_VIEW;
  }
}

export function saveView(kind: TicketKind, view: TicketView) {
  try {
    localStorage.setItem(key(kind), JSON.stringify(view));
  } catch {
    /* storage unavailable — the choice just is not remembered */
  }
}

/** Ticket count of every button for the chosen project. */
export function pickCounts(data: Ticket[], project: string): Record<TicketPick, number> {
  const c = Object.fromEntries(TICKET_PICKS.map((p) => [p, 0])) as Record<TicketPick, number>;
  for (const tk of data) {
    if (project && tk.projectId !== project) continue;
    c[pickOfTab(tabOfTicket(tk))]++;
  }
  return c;
}

/** The owner's button, or the first one that has tickets when they have not chosen. */
export const effectivePick = (data: Ticket[], v: TicketView): TicketPick => v.status || firstPick((p) => pickCounts(data, v.project)[p]);

/** Filter + sort exactly as the list shows it. */
export function applyView(data: Ticket[], v: TicketView, uid: string, q = ""): Ticket[] {
  const term = q.trim().toLowerCase();
  const pick = effectivePick(data, v);
  const list = data.filter(
    (tk) =>
      PICK_TABS[pick].includes(tabOfTicket(tk)) &&
      (!v.project || tk.projectId === v.project) &&
      (v.priority === "all" || tk.priority === v.priority) &&
      (!v.assignee || (v.assignee === "ceo-agent" ? isSarviPerson(tk.assignedTo) : tk.assignedTo?.uid === v.assignee)) &&
      (v.who === "all" ||
        (v.who === "mine" && tk.assignedTo?.uid === uid) ||
        (v.who === "raisedByMe" && tk.raisedBy?.uid === uid) ||
        (v.who === "unassigned" && !tk.assignedTo)) &&
      (!term ||
        tk.id.toLowerCase().includes(term) ||
        tk.title.toLowerCase().includes(term) ||
        tk.raisedBy?.name.toLowerCase().includes(term) ||
        tk.assignedTo?.name.toLowerCase().includes(term)),
  );
  const sorted = sortTickets(list, v.sort, v.dir);
  // DEV-000227: Review follows the Make Live sequence (deploy number) unless the owner picked another sort.
  return pick === "pending" && v.sort === DEFAULT_VIEW.sort ? sorted.sort(byDeployNumber) : sorted;
}
