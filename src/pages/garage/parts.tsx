import { useQuery } from "@tanstack/react-query";

import { Badge } from "@/components/ui/primitives";
import type { ProjectDef } from "@/config/projects";
import { useProject } from "@/context/project";
import { t } from "@/i18n";

/**
 * Garage Guru query. Key `[project.id, "gg", ...key]` — header cha Refresh (`[project.id]`) sagla punha
 * load karto. Core sagla ekdach deto (≤ 5000 garages / 20000 users), mhanun filter browser madhe.
 */
export function useGgQuery<T>(key: (string | number)[], fn: (p: ProjectDef) => Promise<T>, enabled = true) {
  const { project } = useProject();
  return useQuery({ queryKey: [project.id, "gg", ...key], queryFn: () => fn(project), staleTime: 30_000, enabled });
}

export const ActiveBadge = ({ active }: { active: boolean }) => (
  <Badge tone={active ? "green" : "red"} dot>
    {t(active ? "gg.active" : "gg.inactive")}
  </Badge>
);

export const RoleBadge = ({ role }: { role: string }) => <Badge tone={role === "Owner" ? "violet" : "neutral"}>{role === "Owner" ? t("gg.role.owner") : role}</Badge>;

/** Text madhe shodh — sagle dilele fields. */
export const matches = (q: string, ...fields: (string | number | null | undefined)[]) => {
  const s = q.trim().toLowerCase();
  return !s || fields.some((f) => String(f ?? "").toLowerCase().includes(s));
};
