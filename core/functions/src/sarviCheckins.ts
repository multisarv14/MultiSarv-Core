/**
 * DEV-000265 (gap 3): Sarvi speaks first, as Claude does. Every morning at 9:00 IST the owner (Master) gets a brief,
 * and during the day (9:00 to 22:00 IST) a check-in whenever something NEW needs them: a ticket waiting for their
 * answer or approval, or a Sarvi task that failed. Nothing new = no message. They land in the owner's own
 * "Sarvi updates" chat (listed with the other chats) and as a phone notification.
 *
 * Runs inside Core's existing 5-minute job (ceoResumeWaiting): no new scheduled function, no new cost. Never throws.
 * The owner stops or starts them by asking Sarvi in chat (a CHECKINS line, `applyCheckinSwitch`), which sets `off`.
 */
import { logger } from "firebase-functions";

import { pushTo } from "./push.js";
import { briefText, waitingForOwner } from "./sarviChat.js";
import { db, now } from "./shared.js";

/** The owner's own talk for Sarvi's messages (same id rules as a chat: letters, digits, dashes). */
export const UPDATES_CHAT = "sarvi-updates";
const BRIEF_HOUR = 9;
/** A brief missed in the morning (the job was down, or this first ran later in the day) waits for the next day. */
const BRIEF_LAST_HOUR = 12;
const DAY_END_HOUR = 22;
/** At most one check-in per this long, so a burst of changes becomes one message. */
const CHECKIN_GAP_MS = 30 * 60_000;

/** IST date (YYYY-MM-DD) and hour of a moment. */
export function istParts(at: Date): { day: string; hour: number } {
  const ist = new Date(at.getTime() + 5.5 * 3_600_000);
  return { day: ist.toISOString().slice(0, 10), hour: ist.getUTCHours() };
}

export interface CheckinState {
  off?: boolean;
  lastBriefDay?: string;
  lastCheckinAt?: number;
  seenWaiting?: string[];
  seenFailed?: string[];
}

export interface Seen {
  waiting: { id: string; title: string }[];
  failed: { id: string; title: string }[];
}

/**
 * What to send now: the morning brief (once a day from 9:00 IST), or a check-in with only the NEW items (9:00 to
 * 22:00 IST, at most every 30 minutes). Pure, so the rules are tested without Firestore.
 */
export function decide(state: CheckinState, seen: Seen, at: Date, hasOwnBrief: boolean): { brief: boolean; fresh: Seen; quiet: boolean } {
  const { day, hour } = istParts(at);
  const waking = hour >= BRIEF_HOUR && hour < DAY_END_HOUR;
  const brief = hour >= BRIEF_HOUR && hour < BRIEF_LAST_HOUR && !hasOwnBrief && state.lastBriefDay !== day;
  const known = { w: new Set(state.seenWaiting ?? []), f: new Set(state.seenFailed ?? []) };
  const fresh = { waiting: seen.waiting.filter((t) => !known.w.has(t.id)), failed: seen.failed.filter((t) => !known.f.has(t.id)) };
  const tooSoon = Date.now() - (state.lastCheckinAt ?? 0) < CHECKIN_GAP_MS && at.getTime() - (state.lastCheckinAt ?? 0) < CHECKIN_GAP_MS;
  return { brief, fresh, quiet: !waking || tooSoon };
}

/** The check-in text: only what is new, each with what to do. */
export function checkinText(fresh: Seen): string {
  const lines = ["🔔 Sarvi check-in"];
  if (fresh.waiting.length) {
    lines.push(`Waiting for you (${fresh.waiting.length}):`);
    for (const t of fresh.waiting.slice(0, 5)) lines.push(`- ${t.id}: ${t.title}`);
    if (fresh.waiting.length > 5) lines.push(`- and ${fresh.waiting.length - 5} more`);
  }
  if (fresh.failed.length) {
    lines.push(`Stopped with an error (${fresh.failed.length}):`);
    for (const t of fresh.failed.slice(0, 5)) lines.push(`- ${t.title}`);
  }
  lines.push("Open the chat or the ticket to answer; ask me here if you want the details.");
  return lines.join("\n");
}

export async function postUpdate(uid: string, text: string) {
  const ref = db.collection("ceoDiscuss").doc(`${uid}_${UPDATES_CHAT}`);
  const at = new Date();
  await db.runTransaction(async (tx) => {
    const d = await tx.get(ref);
    const turns = (d.get("turns") as { role: string; text: string }[] | undefined) ?? [];
    tx.set(ref, { uid, chatId: UPDATES_CHAT, title: "Sarvi updates", turns: [...turns, { role: "assistant", text }].slice(-20), updatedAt: now() }, { merge: true });
    tx.set(ref.collection("messages").doc(), { you: false, text, at });
  });
  return `/ceo?talk=${UPDATES_CHAT}`;
}

/** Sarvi tasks that failed in the last day (title = their first line). */
async function failedTasks(at: Date): Promise<{ id: string; title: string }[]> {
  const since = at.getTime() - 24 * 3_600_000;
  const snap = await db.collection("ceoTasks").where("status", "==", "failed").limit(50).get();
  return snap.docs
    .filter((d) => ((d.get("updatedAt")?.toMillis?.() as number | undefined) ?? 0) >= since)
    .map((d) => ({ id: d.id, title: `${d.get("ticketId") ? `${d.get("ticketId")} · ` : ""}${String(d.get("command") ?? d.id).split("\n")[0].slice(0, 90)}` }));
}

/** Called from the 5-minute job. Only the Master account (the owner) gets these. */
export async function runCheckins(at = new Date()): Promise<void> {
  try {
    const masters = await db.collection("admins").where("role", "==", "master").limit(3).get();
    for (const m of masters.docs) {
      if (m.get("active") !== true) continue;
      const uid = m.id;
      const ref = db.collection("sarviCheckins").doc(uid);
      const state = ((await ref.get()).data() ?? {}) as CheckinState;
      if (state.off === true) continue;
      const { hour } = istParts(at);
      if (hour < BRIEF_HOUR || hour >= DAY_END_HOUR) continue;
      const [waiting, failed, ownBrief] = await Promise.all([
        waitingForOwner(uid),
        failedTasks(at),
        db.collection("sarviSchedules").where("uid", "==", uid).where("active", "==", true).limit(30).get().then((s) => s.docs.some((d) => d.get("brief") === true)),
      ]);
      const next: CheckinState = { seenWaiting: waiting.map((t) => t.id), seenFailed: failed.map((t) => t.id) };
      // The first run only learns what is already there: the owner is told about what is NEW from then on.
      if (state.seenWaiting === undefined) {
        await ref.set({ ...next, startedAt: now() }, { merge: true });
        continue;
      }
      const plan = decide(state, { waiting, failed }, at, ownBrief);
      if (plan.brief) {
        const text = await briefText(uid);
        if (text) {
          const link = await postUpdate(uid, text);
          await pushTo(uid, { kind: "chat", title: "Sarvi brief", body: text.split("\n").slice(1, 3).join(" · "), link, tag: "sarvi-brief" });
        }
        // The brief already lists what is waiting: those count as told.
        await ref.set({ ...next, lastBriefDay: istParts(at).day, lastCheckinAt: at.getTime() }, { merge: true });
        continue;
      }
      if (plan.quiet || (!plan.fresh.waiting.length && !plan.fresh.failed.length)) {
        // Items that are no longer waiting drop out of "seen", so they are told again if they come back.
        await ref.set({ seenWaiting: (state.seenWaiting ?? []).filter((id) => next.seenWaiting!.includes(id)), seenFailed: (state.seenFailed ?? []).filter((id) => next.seenFailed!.includes(id)) }, { merge: true });
        continue;
      }
      const text = checkinText(plan.fresh);
      const link = await postUpdate(uid, text);
      await pushTo(uid, { kind: "chat", title: "Sarvi check-in", body: text.split("\n").slice(1, 3).join(" · "), link, tag: "sarvi-checkin" });
      await ref.set({ ...next, lastCheckinAt: at.getTime() }, { merge: true });
    }
  } catch (err) {
    logger.warn("sarvi check-ins skipped", { error: String((err as Error)?.message ?? err) });
  }
}

/** Only a message about check-ins or the brief can switch them. */
const SWITCH_ASK = /check[\s-]?ins?|brief|updates|चेक[\s-]?इन|ब्रीफ|अपडेट/i;
const SWITCH_LINE = /^\s*[*_`]*CHECKINS[*_`]*\s*:\s*[*_`]*\s*(on|off)\b.*$/gim;

/** What Sarvi's chat is told about check-ins (so it can answer and switch them). */
export const CHECKINS_PROMPT =
  'CHECK-INS: every morning at 9:00 IST you send the owner a brief, and during the day (9:00 to 22:00 IST) a check-in when something new needs them (a ticket waiting for their answer or approval, or a Sarvi task that failed), in their "Sarvi updates" chat and as a phone notification. Only when the owner\'s latest message asks to stop or start them, end your reply with one line: CHECKINS: off (or CHECKINS: on), and say in one line what changed.';

/** Saves an on/off the owner asked for and drops the line from the reply. */
export async function applyCheckinSwitch(uid: string, said: string, reply: string): Promise<string> {
  let want: "on" | "off" | null = null;
  const text = reply.replace(SWITCH_LINE, (_m, v: string) => {
    want = v.toLowerCase() as "on" | "off";
    return "";
  }).trim();
  if (want && SWITCH_ASK.test(said)) {
    await db.collection("sarviCheckins").doc(uid).set({ off: want === "off", switchedAt: now() }, { merge: true });
  }
  return text;
}
