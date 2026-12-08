import { jsx as _jsx } from "react/jsx-runtime";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/primitives";
import { useProject } from "@/context/project";
import { t } from "@/i18n";
/**
 * Garage Guru query. Key `[project.id, "gg", ...key]` — header cha Refresh (`[project.id]`) sagla punha
 * load karto. Core sagla ekdach deto (≤ 5000 garages / 20000 users), mhanun filter browser madhe.
 */
export function useGgQuery(key, fn, enabled = true) {
    const { project } = useProject();
    return useQuery({ queryKey: [project.id, "gg", ...key], queryFn: () => fn(project), staleTime: 30_000, enabled });
}
export const ActiveBadge = ({ active }) => (_jsx(Badge, { tone: active ? "green" : "red", dot: true, children: t(active ? "gg.active" : "gg.inactive") }));
export const RoleBadge = ({ role }) => _jsx(Badge, { tone: role === "Owner" ? "violet" : "neutral", children: role === "Owner" ? t("gg.role.owner") : role });
/** Text madhe shodh — sagle dilele fields. */
export const matches = (q, ...fields) => {
    const s = q.trim().toLowerCase();
    return !s || fields.some((f) => String(f ?? "").toLowerCase().includes(s));
};
