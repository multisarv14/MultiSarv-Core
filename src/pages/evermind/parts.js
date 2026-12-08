import { jsx as _jsx } from "react/jsx-runtime";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/primitives";
import { useProject } from "@/context/project";
import { t } from "@/i18n";
/**
 * EverMind query. Key `[project.id, "em", ...key]` — header cha Refresh (`[project.id]`) sagla punha load
 * karto. EverMind server sagla ekdach deto (≤ 500 companies / 1000 users), mhanun filter browser madhe.
 */
export function useEmQuery(key, fn) {
    const { project } = useProject();
    return useQuery({ queryKey: [project.id, "em", ...key], queryFn: () => fn(project), staleTime: 30_000 });
}
const PLAN_TONE = { free: "neutral", pro: "violet", business: "blue" };
export const planLabel = (plan) => (["free", "pro", "business"].includes(plan) ? t(`em.plan.${plan}`) : plan);
export const PlanBadge = ({ plan }) => _jsx(Badge, { tone: PLAN_TONE[plan] ?? "neutral", children: planLabel(plan) });
const BILLING = {
    active: { tone: "green", label: "em.billing.active" },
    past_due: { tone: "amber", label: "em.billing.past_due" },
    cancelled: { tone: "neutral", label: "em.billing.cancelled" },
};
export const BillingBadge = ({ status }) => status ? _jsx(Badge, { tone: BILLING[status].tone, children: t(BILLING[status].label) }) : _jsx("span", { className: "text-xs text-muted", children: t("em.billing.none") });
const ROLE_TONE = { owner: "violet", admin: "blue", member: "neutral", viewer: "neutral" };
export const roleLabel = (role) => (role ? t(`em.role.${role}`) : "—");
export const RoleBadge = ({ role }) => (role ? _jsx(Badge, { tone: ROLE_TONE[role], children: roleLabel(role) }) : null);
/** Text madhe shodh — sagle dilele fields. */
export const matches = (q, ...fields) => {
    const s = q.trim().toLowerCase();
    return !s || fields.some((f) => String(f ?? "").toLowerCase().includes(s));
};
/** `2026-10` (this month, local). */
export const thisMonth = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
