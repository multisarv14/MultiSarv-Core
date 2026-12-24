/**
 * DEV-000236: which Firebase Hosting site holds the previews, and which preview channels may be deleted.
 * No imports, so `channels.test.ts` runs without credentials. The `firebase` calls are in `release.ts`.
 */

/** Preview channel name of a task (Firebase Hosting allows 50 channels per site). */
export const channelOf = (taskId: string) => `ceo-${taskId.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10)}`;

/**
 * The site a preview is really deployed to: `firebase hosting:channel:deploy` follows the repo's `firebase.json`,
 * so that wins over the project config (a config saved before `web.site` existed has none, and list / delete
 * then looked at the project's default site). `undefined` = the default site.
 */
export function hostingSite(web: { only?: string; site?: string }, firebaseJson: string | null): string | undefined {
  try {
    const hosting = JSON.parse(firebaseJson ?? "{}").hosting;
    const entry = Array.isArray(hosting) ? hosting.find((h) => web.only && (h.target === web.only || h.site === web.only)) : hosting;
    return entry?.site ?? web.site;
  } catch {
    return web.site;
  }
}

export interface Channel {
  name: string;
  /** Last change (ms) — a re-used channel is not "old". */
  updated: number;
}

export interface TaskState {
  id: string;
  status?: string;
  webPending?: boolean;
  needsRunner?: boolean;
}

/** With this many channels, delete finished ones before a new preview, down to PRUNE_TO. */
const PRUNE_AT = 40;
const PRUNE_TO = 35;
/** Still this full after that: the oldest waiting previews go too, down to FULL_TO, so a new preview can be made. */
const FULL_AT = 48;
const FULL_TO = 45;

/** A runner is using these, or is about to. */
const BUSY = ["routing", "working", "deploying", "releasing"];

/**
 * `all` = every preview channel of the site (not `live`); all of them count, only Sarvi's `ceo-` ones are deleted.
 * `keep` = the channel about to be deployed. Result is oldest first.
 *  1. Finished: the task is Live, discarded or no longer exists (DEV-000183: its preview is not needed).
 *  2. Only when nearly full: tasks still waiting (UAT, Review, failed, limit wait) — never a running one.
 */
export function channelsToDelete(all: Channel[], tasks: TaskState[], keep: string): { name: string; finished: boolean }[] {
  if (all.length < PRUNE_AT) return [];
  const byChannel = new Map(tasks.map((t) => [channelOf(t.id), t]));
  const ours = all.filter((c) => c.name.startsWith("ceo-") && c.name !== keep).sort((a, b) => a.updated - b.updated);
  const finished = (t?: TaskState) => !t || t.status === "rejected" || (t.status === "deployed" && t.webPending !== true);
  const busy = (t?: TaskState) => !!t && (t.needsRunner === true || BUSY.includes(t.status ?? ""));

  const out = ours
    .filter((c) => finished(byChannel.get(c.name)) && !busy(byChannel.get(c.name)))
    .slice(0, all.length - PRUNE_TO)
    .map((c) => ({ name: c.name, finished: true }));
  const left = all.length - out.length;
  if (left < FULL_AT) return out;
  const waiting = ours.filter((c) => !finished(byChannel.get(c.name)) && !busy(byChannel.get(c.name)));
  return [...out, ...waiting.slice(0, left - FULL_TO).map((c) => ({ name: c.name, finished: false }))];
}
