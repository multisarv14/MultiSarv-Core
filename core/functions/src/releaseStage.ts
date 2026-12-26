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

export function releaseOf(task: Record<string, unknown>): { web: ReleaseStage; apk: ReleaseStage; apkUrl: string | null } {
  const merged = ["deployed", "releasing"].includes(String(task.status)) || !!task.deployedAt;
  return {
    web: stage(task.webPending, task.liveAt, merged),
    apk: stage(task.apkPending, task.apkAt, merged),
    apkUrl: typeof task.apkUrl === "string" && task.apkUrl ? task.apkUrl : null,
  };
}
