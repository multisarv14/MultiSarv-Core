import { type ProjectDef } from "@/config/projects";
import { CoreLogo } from "@/components/BrandLogos";
import { MULTISARV_PROJECT, useProjects } from "@/context/projects";
import { cn } from "@/lib/utils";

export type MarkSize = "xs" | "sm" | "md" | "lg" | "xl";

const SIZE: Record<MarkSize, string> = {
  xs: "size-4 text-[8px]",
  sm: "size-6 text-[10px]",
  md: "size-8 text-xs",
  lg: "size-11 text-base",
  xl: "size-20 text-2xl",
};

/**
 * THE project logo — one component for every place a project name / badge appears.
 * Logo set in Projects (`project.logo`) → shown. MultiSarv Core: the 4-colour ring (CoreLogo, same as the
 * left menu and favicon). No logo → letters on the project accent.
 */
export function ProjectMark({ project, size = "md" }: { project: ProjectDef; size?: MarkSize }) {
  const round = size === "xl" ? "rounded-2xl" : size === "xs" ? "rounded" : "rounded-lg";
  // DEV-000212: MultiSarv Core is always the 4-colour ring, whatever logo is saved on its project row.
  if (project.id === MULTISARV_PROJECT.id) return <CoreLogo className={SIZE[size].split(" ")[0]} />;
  const src = project.logo;

  if (src) {
    return (
      <img
        src={src}
        alt=""
        className={cn("shrink-0 bg-white object-contain shadow-sm ring-1 ring-border", round, SIZE[size].split(" ")[0], size === "xl" && "p-1")}
      />
    );
  }
  return (
    <span
      className={cn("flex shrink-0 items-center justify-center font-bold text-white shadow-sm", round, SIZE[size])}
      style={{ background: `linear-gradient(135deg, ${project.accent}, color-mix(in oklab, ${project.accent} 55%, #06b6d4))` }}
    >
      {project.name.slice(0, 2).toUpperCase()}
    </span>
  );
}

const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Sarvi tasks use the Sarvi project id ("garageguru"), the panel registry the ticket / core id ("garage-guru").
 * Exact id first, then the same id or name without dashes / spaces — so the real logo is found either way.
 */
export function findProjectForLogo(all: ProjectDef[], projectId: string, name?: string): ProjectDef | undefined {
  const exact = all.find((p) => p.id === projectId);
  if (exact) return exact;
  const keys = [projectId, name ?? ""].map(norm).filter(Boolean);
  return all.find((p) => keys.includes(norm(p.id)) || keys.includes(norm(p.name)));
}

/** Same mark from a project id (tickets, Sarvi tasks, drive items …) — live from the registry. */
export function ProjectLogo({ projectId, name, size = "sm" }: { projectId: string; name?: string; size?: MarkSize }) {
  const all = useProjects();
  const project =
    projectId === MULTISARV_PROJECT.id
      ? { ...MULTISARV_PROJECT, ...all.find((p) => p.id === projectId) }
      : (findProjectForLogo(all, projectId, name) ?? { ...MULTISARV_PROJECT, id: projectId, name: name ?? projectId, accent: "#64748b" });
  return <ProjectMark project={project} size={size} />;
}
