/** DEV-000245: per-project setup checklist on the first Registry tab. Item so far: the linked chat group. */
import { CheckCircle2, Circle, MinusCircle } from "lucide-react";
import { Link } from "react-router-dom";

import type { Overview } from "@/api/registry";
import { ProjectLogo } from "@/components/ProjectMark";
import { Card, CardHeader } from "@/components/ui/primitives";
import { isSuper, useAdmin } from "@/context/session";
import { t } from "@/i18n";

export function SetupChecklist({ rows }: { rows: NonNullable<Overview["checklist"]> }) {
  // Linking is done in Projects → Edit, which is super admin only.
  const sup = isSuper(useAdmin());
  const linkable = rows.filter((r) => r.chatGroup !== null);

  return (
    <Card className="mt-4">
      <CardHeader title={t("projects.checklist.title")} subtitle={t("projects.checklist.chatGroupCount", { n: linkable.filter((r) => r.chatGroup).length, total: linkable.length })} />
      <ul className="max-h-96 divide-y divide-border overflow-y-auto">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
            <ProjectLogo projectId={r.id} name={r.name} size="sm" />
            <span className="min-w-0 flex-1 truncate font-medium">{r.name}</span>
            <span className="inline-flex items-center gap-1.5 text-xs">
              {r.chatGroup ? <CheckCircle2 className="size-4 text-emerald-600" /> : r.chatGroup === false ? <Circle className="size-4 text-amber-600" /> : <MinusCircle className="size-4 text-muted" />}
              {t("projects.chatGroup.label")}: {t(r.chatGroup ? "projects.checklist.linked" : r.chatGroup === false ? "projects.checklist.notLinked" : "projects.checklist.notInProjects")}
            </span>
            {sup && r.chatGroup === false && (
              <Link to={`/projects/${r.id}`} className="text-xs font-medium text-accent hover:underline">
                {t("projects.checklist.open")}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
