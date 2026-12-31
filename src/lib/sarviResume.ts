/**
 * DEV-000265: which Sarvi chat to open when the owner comes back to the Sarvi page — the one they had open last
 * (saved per user on the server, so the web and the app agree), else the newest talk or task chat of theirs.
 * Pure, so it is tested without Firestore (`npm test`). Same rules as `pickSarviResume` in mobile ceo_repository.dart.
 */
export type ResumeTarget = { kind: "task" | "talk"; id: string };

type Talk = { chatId: string; updatedAt: number; startedTaskId: string | null };
type Task = { id: string; createdBy: string | null; updatedAt: Date | null; createdAt: Date | null };

export function pickSarviResume(last: ResumeTarget | null, talks: readonly Talk[], tasks: readonly Task[], uid: string | null): ResumeTarget | null {
  if (last) return last;
  let best: { at: number; target: ResumeTarget } | null = null;
  const offer = (at: number, target: ResumeTarget) => {
    if (at > 0 && (!best || at > best.at)) best = { at, target };
  };
  // A talk that raised a ticket opens that ticket's task chat (where the talk went on).
  for (const c of talks) offer(c.updatedAt, c.startedTaskId ? { kind: "task", id: c.startedTaskId } : { kind: "talk", id: c.chatId });
  for (const x of tasks) if (uid && x.createdBy === uid) offer((x.updatedAt ?? x.createdAt)?.getTime() ?? 0, { kind: "task", id: x.id });
  return (best as { target: ResumeTarget } | null)?.target ?? null;
}

