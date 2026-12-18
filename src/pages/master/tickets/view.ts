import { TICKET_TABS, tabOfTicket, type Ticket, type TicketKind, type TicketPriority, type TicketTab } from "@/api/tickets";

import { sortTickets, type SortKey } from "./sort";

/** List filters + sort. Saved per ticket kind so the list and the ticket page (Next / Previous) share one order. */
export interface TicketView {
  /** The tab (same tabs as the Sarvi page, DEV-000192). */
  status: TicketTab;
  project: string;
  assignee: string;
  priority: "all" | TicketPriority;
  who: "all" | "mine" | "raisedByMe" | "unassigned";
  sort: SortKey;
  dir: "asc" | "desc";
}

export const DEFAULT_VIEW: TicketView = { status: "open", project: "", assignee: "", priority: "all", who: "all", sort: "updated", dir: "desc" };

const key = (kind: TicketKind) => `core.tickets.view.${kind}`;

export function loadView(kind: TicketKind): TicketView {
  try {
    const v = { ...DEFAULT_VIEW, ...JSON.parse(localStorage.getItem(key(kind)) ?? "{}") } as TicketView;
    // A choice saved before the shared tabs ("all") falls back to Open.
    return TICKET_TABS.includes(v.status) ? v : { ...v, status: DEFAULT_VIEW.status };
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

/** Filter + sort exactly as the list shows it. */
export function applyView(data: Ticket[], v: TicketView, uid: string, q = ""): Ticket[] {
  const term = q.trim().toLowerCase();
  const list = data.filter(
    (tk) =>
      tabOfTicket(tk) === v.status &&
      (!v.project || tk.projectId === v.project) &&
      (v.priority === "all" || tk.priority === v.priority) &&
      (!v.assignee || tk.assignedTo?.uid === v.assignee) &&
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
  return sortTickets(list, v.sort, v.dir);
}
