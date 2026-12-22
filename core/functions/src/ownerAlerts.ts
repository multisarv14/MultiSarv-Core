/**
 * DEV-000226: pure rules for the owner's ticket alerts (no Firebase here, so they can be unit-tested).
 * `ownerNotify.ts` sends them.
 */
export const ALERT_EVENTS = ["ready", "live", "apk", "closed", "blocked"] as const;
export type AlertEvent = (typeof ALERT_EVENTS)[number];
export type AlertPrefs = Record<AlertEvent, boolean>;

const HOLD_LABEL: Record<string, string> = { fixError: "Fix error", liveFailed: "Live failed", waitingYou: "Waiting for you" };

/** Missing = on (default all on). */
export const prefsOf = (raw: unknown): AlertPrefs => {
  const r = (raw ?? {}) as Record<string, unknown>;
  return Object.fromEntries(ALERT_EVENTS.map((e) => [e, r[e] !== false])) as AlertPrefs;
};

export interface Alert {
  event: AlertEvent;
  /** Short key so one change is stored once even if the trigger retries. */
  key: string;
  headline: string;
  line: string;
}

export type AlertTicket = Record<string, unknown> & {
  status?: string;
  holdReason?: string;
  release?: { web?: unknown; apk?: unknown };
  apkBuild?: { state?: string; reason?: string | null };
};

const blocked = (reason: unknown): Alert => {
  const why = HOLD_LABEL[String(reason)] ?? "Waiting for you";
  return { event: "blocked", key: `hold-${String(reason ?? "x")}`, headline: `Hold - ${why}`, line: `Blocked: ${why}.` };
};

/** What happened between two versions of a ticket. */
export function alertsFor(before: AlertTicket, after: AlertTicket, summary: string | null): Alert[] {
  const out: Alert[] = [];
  const st = after.status;
  if (st !== before.status) {
    if (st === "readyForApproval") out.push({ event: "ready", key: "ready", headline: "Ready for Approval", line: summary || "Ready for your review." });
    if (st === "live") out.push({ event: "live", key: "live", headline: "Live", line: "The ticket is Live." });
    if (st === "closed") out.push({ event: "closed", key: "closed", headline: "Closed", line: "The ticket is Closed." });
    if (st === "hold") out.push(blocked(after.holdReason));
  } else if (st === "hold" && after.holdReason !== before.holdReason) {
    out.push(blocked(after.holdReason));
  }
  if (after.release?.web === "live" && before.release?.web !== "live" && st !== "live") {
    out.push({ event: "live", key: "web-live", headline: "Web live", line: "The web release is live." });
  }
  const build = after.apkBuild?.state;
  if (build !== before.apkBuild?.state) {
    if (build === "ready") out.push({ event: "apk", key: "apk-ready", headline: "APK ready", line: "The APK build finished — ready to download." });
    if (build === "failed") out.push({ event: "apk", key: "apk-failed", headline: "APK failed", line: `APK build failed: ${String(after.apkBuild?.reason || "no reason recorded")}` });
  }
  return out;
}
