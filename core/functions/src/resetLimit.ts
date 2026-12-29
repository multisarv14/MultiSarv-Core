/**
 * DEV-000233: request limits for the public Garage Guru password reset. Pure logic (no Firebase) so it can be tested.
 * The limits count every request, whether or not the number is registered, so they tell the caller nothing.
 */
export interface Limit {
  /** Requests allowed inside one window. */
  max: number;
  windowMs: number;
  /** Minimum gap between two requests. */
  gapMs?: number;
}

export interface Counter {
  start: number;
  count: number;
  last: number;
}

export const LIMITS = {
  number: { max: 5, windowMs: 24 * 60 * 60 * 1000, gapMs: 60 * 1000 },
  ip: { max: 10, windowMs: 60 * 60 * 1000 },
  /** All callers together — a backstop when the sender keeps changing IP and number. */
  all: { max: 100, windowMs: 60 * 60 * 1000 },
} satisfies Record<string, Limit>;

/** The counter after one more request, or null when this request is over the limit. */
export function take(prev: Partial<Counter> | undefined, limit: Limit, at: number): Counter | null {
  if (limit.gapMs && prev?.last !== undefined && at - prev.last < limit.gapMs) return null;
  const open = prev?.start !== undefined && at - prev.start < limit.windowMs;
  const count = open ? (prev?.count ?? 0) : 0;
  if (count >= limit.max) return null;
  return { start: open ? prev!.start! : at, count: count + 1, last: at };
}

/**
 * Caller's address: the last `x-forwarded-for` entry is the one Google's front end adds. Earlier entries come from
 * the caller and can be faked, so they are ignored.
 */
export function clientIp(forwardedFor: string | string[] | undefined, fallback: string | undefined): string {
  const last = [forwardedFor ?? []].flat().join(",").split(",").map((s) => s.trim()).filter(Boolean).pop();
  return last || fallback || "unknown";
}
