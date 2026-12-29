/** DEV-000245: the chat group linked to a project — core `projectChatGroup` / `setProjectChatGroup`. */
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { callCore } from "@/lib/firebase";

export interface ProjectChatGroup {
  /** `member` = the signed-in user is in the group (can open it). */
  linked: { chatId: string; name: string; member: boolean } | null;
  /** Super admin only: groups the user is in. `taken` = linked to another project (`takenBy` = its name, if visible). */
  options?: { chatId: string; name: string; taken: boolean; takenBy: string | null }[];
}

const KEY = "projectChatGroup";

export const useProjectChatGroup = (id: string, enabled = true) =>
  useQuery({
    queryKey: [KEY, id],
    queryFn: () => callCore<ProjectChatGroup>("projectChatGroup", { id }),
    enabled,
    staleTime: 0,
  });

/** After a change: every project's answer, as a group freed by one project is offered to the others. */
export function useRefreshProjectChatGroups() {
  const qc = useQueryClient();
  // `reg`: the Registry checklist shows the same link.
  return () => Promise.all([KEY, "reg"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
}

/** The free group whose name matches the project's (case, spaces and dashes do not count). */
export function suggestedGroup(options: NonNullable<ProjectChatGroup["options"]>, ...names: string[]) {
  const norm = (v: string) => v.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");
  const wanted = new Set(names.map(norm).filter(Boolean));
  return options.find((o) => !o.taken && wanted.has(norm(o.name)));
}
