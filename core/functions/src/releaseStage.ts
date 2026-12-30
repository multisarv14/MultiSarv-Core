/**
 * Release stage of a ticket's Sarvi task (Web live / APK) — pure, so the chips on the ticket, the live trigger and the
 * one-time backfill (DEV-000221) all come from the same rule.
 *
 * `pending` = merged, not released yet · `live` = released · `none` = merged and nothing needs releasing (no web / APK
 * change) · null = not known (old task, or not merged yet).
 */
export type ReleaseStage = "pending" | "live" | "none" | null;

const stage = (pending: unknown, at: unknown, merged: boolean): ReleaseStage => (pending === true ? "pending" : at ? "live" : merged && pending === false ? "none" : null);

/**
 * DEV-000233: the task is merged and nothing of it waits for the website — e.g. another ticket's "Web live" run shipped
 * it too. Make Live then has nothing to deploy.
 */
export function webIsOut(task: Record<string, unknown>): boolean {
  const web = releaseOf(task).web;
  return ["deployed", "releasing"].includes(String(task.status)) && (web === "live" || web === "none");
}

/**
 * DEV-000252: what a Live ticket still waits for before it closes by itself. `apk` = a new APK is needed and not built yet
 * (an older ticket where the owner chose "APK not needed" does not wait); `release` = its task is still on the way out;
 * null = close it now. `task` null = a developer's ticket, nothing to wait for.
 */
export function closeWaitsFor(task: Record<string, unknown> | null, apkChoice: unknown): "apk" | "release" | null {
  if (!task) return null;
  // Closing is final, so unfinished work waits too: paused on the usage limit, or failed before it was ever merged.
  const unfinished = ["routing", "needsProject", "working", "waitingLimit", "waitingYou", "preview", "approved", "deploying"].includes(String(task.status)) || (task.status === "failed" && !task.deployedAt);
  if (task.webPending === true || unfinished) return "release";
  return task.apkPending === true && apkChoice !== "none" ? "apk" : null;
}

export function releaseOf(task: Record<string, unknown>): { web: ReleaseStage; apk: ReleaseStage; apkUrl: string | null } {
  const merged = ["deployed", "releasing"].includes(String(task.status)) || !!task.deployedAt;
  return {
    web: stage(task.webPending, task.liveAt, merged),
    apk: stage(task.apkPending, task.apkAt, merged),
    apkUrl: typeof task.apkUrl === "string" && task.apkUrl ? task.apkUrl : null,
  };
}
