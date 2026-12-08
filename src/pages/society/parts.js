import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { COMMITTEE_ROLES, STAFF_ROLES } from "@/api/society";
import { Badge, Input } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { enumLabel } from "./state";
const BILL = {
    PAID: { tone: "green", label: "soc.bill.PAID" },
    PARTIAL: { tone: "amber", label: "soc.bill.PARTIAL" },
    UNPAID: { tone: "red", label: "soc.bill.UNPAID" },
};
export const billLabel = (s) => t(BILL[s].label);
export const BillBadge = ({ status }) => _jsx(Badge, { tone: BILL[status].tone, children: billLabel(status) });
const TICKET = {
    OPEN: { tone: "red", label: "soc.ticket.OPEN" },
    IN_PROGRESS: { tone: "amber", label: "soc.ticket.IN_PROGRESS" },
    RESOLVED: { tone: "green", label: "soc.ticket.RESOLVED" },
};
export const ticketLabel = (s) => t(TICKET[s].label);
export const TicketBadge = ({ status }) => _jsx(Badge, { tone: TICKET[status].tone, children: ticketLabel(status) });
const VISITOR = {
    INSIDE: { tone: "blue", label: "soc.visitor.INSIDE" },
    EXITED: { tone: "neutral", label: "soc.visitor.EXITED" },
    PRE_APPROVED: { tone: "violet", label: "soc.visitor.PRE_APPROVED" },
    REJECTED: { tone: "red", label: "soc.visitor.REJECTED" },
};
export const visitorLabel = (s) => t(VISITOR[s].label);
export const VisitorBadge = ({ status }) => _jsx(Badge, { tone: VISITOR[status].tone, children: visitorLabel(status) });
export const roleGroup = (role) => COMMITTEE_ROLES.includes(role) ? "committee" : STAFF_ROLES.includes(role) ? "staff" : "members";
const ROLE_TONE = { committee: "violet", members: "neutral", staff: "cyan" };
/** `label` — society cha swatahcha role naav (asel tar), rang base role pramane. */
export const SocietyRoleBadge = ({ role, label }) => (_jsx(Badge, { tone: ROLE_TONE[roleGroup(role)], children: label || enumLabel(role) }));
/** List var search + filters chi oli. */
export function SearchBox({ value, onChange, placeholder }) {
    return (_jsx(Input, { className: "min-w-0 flex-1 sm:w-64 sm:flex-none", value: value, placeholder: placeholder, onChange: (e) => onChange(e.target.value) }));
}
/** Lahan "label: value" summary chips (totals). */
export function Totals({ items }) {
    return (_jsx("div", { className: "mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4", children: items.map((i) => (_jsxs("div", { className: "rounded-xl border border-border bg-surface px-3 py-2.5", children: [_jsx("p", { className: "text-[11px] text-muted", children: i.label }), _jsx("p", { className: `mt-0.5 text-base font-semibold tabular ${i.tone ?? ""}`, children: i.value })] }, i.label))) }));
}
/** Text madhe shodh — sagle dilele fields. */
export const matches = (q, ...fields) => {
    const s = q.trim().toLowerCase();
    return !s || fields.some((f) => String(f ?? "").toLowerCase().includes(s));
};
