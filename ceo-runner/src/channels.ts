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
  ticketId?: string | null;
}

/** With this many channels, delete old ones before a new preview, down to PRUNE_TO. */
const PRUNE_AT = 40;
const PRUNE_TO = 35;

/**
 * Only a preview whose ticket is Closed or Discarded may be deleted (CEO's rule, DEV-000236). Discarded is stored
 * as `closed` too, so `closedTickets` covers both. Everything else is kept: Live, UAT, Review, Hold, a task without
 * a ticket, a channel without a task, and channels Sarvi did not make.
 * `all` = every preview channel of the site (not `live`); `keep` = the one about to be deployed. Oldest first.
 */
export function channelsToDelete(all: Channel[], tasks: TaskState[], closedTickets: Set<string>, keep: string): string[] {
  if (all.length < PRUNE_AT) return [];
  const closed = new Set(tasks.filter((t) => t.ticketId && closedTickets.has(t.ticketId)).map((t) => channelOf(t.id)));
  return all
    .filter((c) => closed.has(c.name) && c.name !== keep)
    .sort((a, b) => a.updated - b.updated)
    .slice(0, all.length - PRUNE_TO)
    .map((c) => c.name);
}
