import { PRIORITY_RANK, TICKET_STATUSES } from "@/api/tickets";
import { moduleLabel } from "./shared";
export const SORT_KEYS = ["number", "date", "priority", "status", "module"];
export const SORT_LABEL = {
    number: "tickets.sort.number",
    date: "tickets.sort.date",
    priority: "tickets.col.priority",
    status: "tickets.col.status",
    module: "tickets.col.module",
};
const time = (d) => d?.getTime() ?? 0;
/** Chadhta kram (asc) — desc sathi ulta. Barobari asel tar ticket number. */
function compare(a, b, key) {
    const diff = key === "date"
        ? time(a.createdAt) - time(b.createdAt)
        : key === "priority"
            ? PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
            : key === "status"
                ? TICKET_STATUSES.indexOf(a.status) - TICKET_STATUSES.indexOf(b.status)
                : key === "module"
                    ? // Module nasleli (juni) tickets shevti.
                        (a.module ? 0 : 1) - (b.module ? 0 : 1) || moduleLabel(a.module).localeCompare(moduleLabel(b.module))
                    : 0;
    return diff || a.number - b.number;
}
export const sortTickets = (list, key, dir) => {
    const sign = dir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => sign * compare(a, b, key));
};
