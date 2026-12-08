import { useQuery } from "@tanstack/react-query";
import { createContext, useContext } from "react";
import { useProject } from "@/context/project";
export const SocietyContext = createContext(null);
export function useSociety() {
    const ctx = useContext(SocietyContext);
    if (!ctx)
        throw new Error("useSociety outside SocietyShell");
    return ctx;
}
const storeKey = (projectId) => `ms-society-${projectId}`;
export function savedSociety(projectId) {
    try {
        return localStorage.getItem(storeKey(projectId));
    }
    catch {
        return null;
    }
}
export function saveSociety(projectId, code) {
    try {
        localStorage.setItem(storeKey(projectId), code);
    }
    catch {
        /* private mode — fakt ya session sathi */
    }
}
/**
 * Nivadlelya society chi query. Key `[project.id, "soc", code, name]` — header cha Refresh
 * (`[project.id]`) sagla punha load karto.
 */
export function useSocietyQuery(name, fn) {
    const { project } = useProject();
    const { current } = useSociety();
    const code = current?.code ?? "";
    return useQuery({
        queryKey: [project.id, "soc", code, name],
        queryFn: () => fn(project, code),
        enabled: !!code,
        staleTime: 30_000,
    });
}
/** `IN_PROGRESS` → "In progress" (app enum strings). */
export const enumLabel = (s) => {
    const x = s.toLowerCase().replace(/_/g, " ").trim();
    return x ? x[0].toUpperCase() + x.slice(1) : "—";
};
