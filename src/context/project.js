import { createContext, useContext } from "react";
export const ProjectContext = createContext(null);
/** Current project (URL `/p/:projectId`) ani signed-in admin. */
export function useProject() {
    const ctx = useContext(ProjectContext);
    if (!ctx)
        throw new Error("useProject outside ProjectContext");
    return ctx;
}
export const allows = (menus, menu) => menus.includes("*") || menus.includes(menu);
/** Ya admin la ha menu (ani tyatli actions) aahe ka. */
export function useCan() {
    const { menus } = useProject();
    return (menu) => allows(menus, menu);
}
