import { type ProjectDef } from "@/config/projects";
import { useCoreLogo } from "@/context/company";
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
 * Logo set in Projects (`project.logo`) → shown. MultiSarv Core: its own logo (Settings → Company,
 * same as the left menu), `favicon.svg` only as fallback. No logo → letters on the project accent.
 */
export function ProjectMark({ project, size = "md" }: { project: ProjectDef; size?: MarkSize }) {
  const coreLogo = useCoreLogo();
  const isCore = project.id === MULTISARV_PROJECT.id;
  const src = project.logo || (isCore ? coreLogo || `${import.meta.env.BASE_URL}favicon.svg` : "");
  const round = size === "xl" ? "rounded-2xl" : size === "xs" ? "rounded" : "rounded-lg";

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

/** "garage-guru" / "garageguru" / "Garage Guru" → "garageguru": Sarvi project ids and Projects ids can differ only in punctuation. */
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Same mark from a project id (tickets, Sarvi tasks, drive items …) — live from the registry (the Projects page).
 * Sarvi's own project id (e.g. `garageguru`) can differ from the Projects id (`garage-guru`), so when the exact id
 * is not found the full project is looked up by id / name ignoring punctuation and case — that keeps its logo.
 */
export function ProjectLogo({ projectId, name, size = "sm" }: { projectId: string; name?: string; size?: MarkSize }) {
  const all = useProjects();
  const found =
    all.find((p) => p.id === projectId) ?? all.find((p) => key(p.id) === key(projectId) || (!!name && key(p.name) === key(name)));
  const project =
    projectId === MULTISARV_PROJECT.id
      ? { ...MULTISARV_PROJECT, ...found }
      : (found ?? { ...MULTISARV_PROJECT, id: projectId, name: name ?? projectId, accent: "#64748b" });
  return <ProjectMark project={project} size={size} />;
}
