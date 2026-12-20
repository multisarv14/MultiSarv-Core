/**
 * DEV-000226: tell the owner about ticket events so they never have to ask "is it done?".
 *
 * Owner = every active Master (Core role `master`). Events, for every project / both ticket kinds:
 *   ready   Ready for Approval (title + one line of what changed)
 *   live    Live (ticket status Live, or the Web release went live)
 *   apk     APK ready / APK failed (reason) — `apkBuild` from DEV-000225
 *   closed  Closed
 *   blocked Hold (Fix error / Live failed / Waiting for you) with the reason
 *
 * Channels: bell (`admins/{uid}/inbox`, type "ticket" → tap opens the ticket on web and phone) and a push to the phone.
 * Flood control: the first push goes at once; more events inside PUSH_WINDOW_MS only go to the bell and are folded
 * into ONE digest push by `flushOwnerDigest` (every 2 min). Each event type can be switched off in Settings
 * (`admins/{uid}.ticketAlerts`, default all on).
 */
import { logger } from "firebase-functions";
import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";

import { alertsFor, ALERT_EVENTS, prefsOf, type AlertEvent, type AlertTicket as T } from "./ownerAlerts.js";
import { pushTo } from "./push.js";
import { callable, db, FieldValue, fail, isMaster, loadAdmin, now } from "./shared.js";

/** Pushes closer than this are folded into one digest. */
const PUSH_WINDOW_MS = 2 * 60_000;
const MAX_PENDING = 20;

const PATH = { client: "/client-tickets", dev: "/dev-tickets" } as const;

const firstLine = (s: unknown) => String(s ?? "").split("\n")[0]!.trim().slice(0, 160);

export const onTicketAlert = onDocumentUpdated("tickets/{id}", async (event) => {
  const before = event.data?.before.data() as T | undefined;
  const after = event.data?.after.data() as T | undefined;
  if (!before || !after) return;
  try {
    // "What changed" is only needed for Ready for Approval: the first line of the Sarvi task summary.
    let summary: string | null = null;
    if (after.status === "readyForApproval" && before.status !== "readyForApproval" && typeof after.ceoTaskId === "string") {
      summary = firstLine((await db.collection("ceoTasks").doc(after.ceoTaskId).get()).get("summary")) || null;
    }
    const alerts = alertsFor(before, after, summary);
    if (!alerts.length) return;

    const id = event.params.id;
    const kind = after.kind === "client" ? "client" : "dev";
    const link = `${PATH[kind]}/${id}`;
    const owners = (await db.collection("admins").where("role", "==", "master").get()).docs.filter((d) => isMaster(d.data() as never));
    for (const a of alerts) {
      for (const o of owners) {
        if (!prefsOf(o.get("ticketAlerts"))[a.event]) continue;
        const title = `${a.headline} — #${id}`;
        const body = `${String(after.title ?? "")}\n${a.line}`;
        // Same event id → same doc: a retried trigger never notifies twice.
        const doc = o.ref.collection("inbox").doc(`ta-${event.id}-${a.key}`.slice(0, 200));
        const created = await doc.create({ title, body, byName: "MultiSarv", isRead: false, createdAt: now(), type: "ticket", ticketKind: kind, ticketId: id, link, alert: a.event }).then(
          () => true,
          (e: { code?: number }) => (e.code === 6 ? false : Promise.reject(e)),
        );
        if (created) await pushOrFold(o.id, { title, body: `${String(after.title ?? "")} · ${a.line}`.slice(0, 180), link, ticketId: id, line: `#${id} ${a.headline}` });
      }
    }
  } catch (err) {
    // A failed alert never blocks the ticket change.
    logger.warn("owner alert failed", { id: event.params.id, err });
  }
});

interface PushState {
  lastPushAt?: number;
  pending?: string[];
  pendingCount?: number;
}

/** First push goes now; pushes inside the window are queued for the digest. */
async function pushOrFold(uid: string, p: { title: string; body: string; link: string; ticketId: string; line: string }) {
  const ref = db.collection("ownerNotifyState").doc(uid);
  const send = await db.runTransaction(async (tx) => {
    const s = ((await tx.get(ref)).data() ?? {}) as PushState;
    if (Date.now() - (s.lastPushAt ?? 0) >= PUSH_WINDOW_MS && !s.pendingCount) {
      tx.set(ref, { lastPushAt: Date.now(), pending: [], pendingCount: 0 }, { merge: true });
      return true;
    }
    tx.set(ref, { pending: [...(s.pending ?? []), p.line].slice(-MAX_PENDING), pendingCount: (s.pendingCount ?? 0) + 1 }, { merge: true });
    return false;
  });
  if (send) await pushTo(uid, { kind: "ticket", title: p.title, body: p.body, link: p.link, tag: `owner-${p.ticketId}`, ticketId: p.ticketId });
}

/** One push for everything that was folded while the window was open. */
export const flushOwnerDigest = onSchedule({ schedule: "every 2 minutes", region: "asia-south1", timeoutSeconds: 120 }, async () => {
  const snap = await db.collection("ownerNotifyState").where("pendingCount", ">", 0).get();
  for (const d of snap.docs) {
    const s = d.data() as PushState;
    if (Date.now() - (s.lastPushAt ?? 0) < PUSH_WINDOW_MS) continue;
    const n = s.pendingCount ?? 0;
    const lines = s.pending ?? [];
    // Claim first, so an overlapping run cannot send it twice.
    const claimed = await db.runTransaction(async (tx) => {
      const cur = ((await tx.get(d.ref)).data() ?? {}) as PushState;
      if (!cur.pendingCount) return false;
      tx.set(d.ref, { lastPushAt: Date.now(), pending: [], pendingCount: 0 }, { merge: true });
      return true;
    });
    if (!claimed) continue;
    const more = n > 3 ? ` +${n - 3} more` : "";
    await pushTo(d.id, { kind: "ticket", title: `${n} ticket updates`, body: lines.slice(0, 3).join(" · ") + more, link: "/dev-tickets", tag: "owner-digest" });
  }
});

/** Settings → Ticket alerts. Owner (Master) only. */
async function requireOwner(req: { auth?: { uid: string } }) {
  const uid = req.auth?.uid;
  if (!uid) fail("unauthenticated", "signIn");
  const me = await loadAdmin(uid!);
  if (!isMaster(me)) fail("permission-denied", "masterOnly");
  return uid!;
}

export const getTicketAlerts = callable<unknown>(async (req) => {
  const uid = await requireOwner(req);
  return { prefs: prefsOf((await loadAdmin(uid))?.["ticketAlerts" as never]) };
});

export const setTicketAlerts = callable<{ event?: string; on?: boolean }>(async (req) => {
  const uid = await requireOwner(req);
  const ev = req.data.event as AlertEvent;
  if (!ALERT_EVENTS.includes(ev) || typeof req.data.on !== "boolean") fail("invalid-argument", "badAlert");
  await db.collection("admins").doc(uid).update({ [`ticketAlerts.${ev}`]: req.data.on, updatedAt: FieldValue.serverTimestamp() });
  return { prefs: prefsOf((await loadAdmin(uid))?.["ticketAlerts" as never]) };
});
