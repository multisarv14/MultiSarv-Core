/**
 * Make Live / Send back / APK choice — the simple owner flow on top of the existing deploy queue.
 *
 * Make Live (one tap, after "Are you sure?"): approves the ticket if needed, then runs the EXISTING release steps in
 * queue order — `startDeployBatch` (merge, checks, backend deploy, live check with the automatic rollback), then the
 * existing "live" runner action (website + rules + live page check). This file only calls them; the runner is unchanged.
 * Any failed step leaves the ticket Pending (never half-live) with the reason on the ticket (`makeLiveError`).
 *
 * APK choice (set at Make Live): `none` | `now` | `later`. A Live ticket closes by itself when it is `none`, when the
 * APK is built, or when there is nothing to build. `later` keeps a small "APK later" label (`apkLater`) until the next
 * APK build — whichever ticket asks for it — which includes every "later" ticket and removes the label.
 */
import { logger } from "firebase-functions";
import { onDocumentUpdated } from "firebase-functions/v2/firestore";

import { approveTask, startDeployBatch, taskAction } from "./ceo.js";
import { webIsOut } from "./releaseStage.js";
import { mayMessage } from "./ticketHold.js";
import { callable,db, FieldValue, hasSarvi, isMaster, isSuperRole, fail, now, str } from "./shared.js";
import { CEO_PERSON, ceoSay, ceoTaskOf, isSarviTicket, log, logMove, statusPatch, ticketFor } from "./tickets.js";

export const APK_CHOICES = ["none", "now", "later"] as const;
type ApkChoice = (typeof APK_CHOICES)[number];

export const manual = (v: unknown) => ((v as unknown[] | undefined) ?? []).filter((x): x is string => typeof x === "string" && !!x.trim());

/** Manual steps of everything that would deploy in this batch (the queue + this task). Same list the old confirm dialog showed. */
export async function stepsFor(pid: string, extra: string[]) {
  const snap = await db.collection("ceoTasks").where("status", "==", "approved").get();
  return [...new Set([...extra, ...snap.docs.filter((d) => d.get("projectId") === pid).flatMap((d) => manual(d.get("manualSteps")))])];
}

/**
 * Make Live. `confirmSteps` is sent only after the owner has read the manual steps this call returns
 * (`{ ok: false, steps }` = nothing was started yet).
 */
export const ticketMakeLive = callable<{ id?: string; apk?: string; confirmSteps?: boolean }>(async (req) => {
  const { ref, data, me, by } = await ticketFor(req, req.data.id, "status");
  // DEV-000231: releasing Sarvi's work is approving it — Master only.
  if (isSarviTicket(data) ? !isMaster(me) : !isSuperRole(me)) fail("permission-denied", isSarviTicket(data) ? "sarviMasterApproves" : "ceoTicketDenied");
  const apk =(APK_CHOICES as readonly string[]).includes(String(req.data.apk)) ? (req.data.apk as ApkChoice) : "none";
  const from = String(data.status);
  // Approve first: Make Live only ships a ticket the owner has already Approved (the app, web and old builds all hit this).
  if (from !== "approved") fail("failed-precondition", "makeLiveNeedsApproval");
  const task = await ceoTaskOf(data);
  const choice = { apkChoice: apk, apkLater: apk === "later", makeLiveError: FieldValue.delete() };

  // A ticket without a Sarvi task (a developer's ticket): there is nothing for the queue to deploy — it goes Live.
  if (!task) {
    await ref.update({ ...statusPatch("live"), ...choice, makeLiveRunning: false, updatedBy: by, updatedAt: now() });
    await logMove(ref, by, from, "live");
    return { ok: true };
  }
  const t = (await db.collection("ceoTasks").doc(task.id).get()).data() ?? {};
  const pid = String(t.projectId ?? "");
  if (!pid) fail("failed-precondition", "ceoBadAction");
  // DEV-000233: already released (another ticket's Web live run shipped it too): nothing to deploy — the ticket goes
  // Live, and `onTicketMadeLive` closes it by the APK choice. This used to answer "Sarvi is busy".
  if (webIsOut(t)) {
    await ref.update({ ...statusPatch("live"), ...choice, makeLiveRunning: false, updatedBy: by, updatedAt: now() });
    await logMove(ref, by, from, "live");
    await ceoSay(ref, "🚀 This change was already released, so nothing was deployed again.");
    if (apk === "now" && t.apkPending === true) {
      await db.collection("ceoTasks").doc(task.id).update({ makeLive: { apk, by: me.name, at: now() }, updatedAt: now() });
      await continueMakeLive(pid, me.name, true);
    }
    return { ok: true };
  }
  const revive = t.status === "failed" && from === "approved";
  // Already merged, but the website is still to release: Make Live finishes the job.
  const merged = t.status === "deployed" && t.webPending === true;
  if (!(t.status === "preview" || t.status === "approved" || revive || merged)) fail("failed-precondition", from === "approved" ? "ceoBusy" : "badStatusMove");
  if (t.pending || t.needsRunner === true) fail("failed-precondition", "ceoBusy");

  const steps = await stepsFor(pid, t.status === "approved" || merged ? [] : manual(t.manualSteps));
  if (steps.length && req.data.confirmSteps !== true) return { ok: false, steps };

  if (t.status === "preview") {
    await approveTask(task.id, me.name);
  } else if (revive) {
    // A failed Make Live: back to the queue (the failed run changed nothing on production — it was rolled back or never pushed).
    await db.collection("ceoTasks").doc(task.id).update({ status: "approved", approvedAt: now(), rolledBack: null, progress: null, updatedAt: now() });
  }
  if (from === "readyForApproval") {
    await ref.update({ ...statusPatch("approved"), updatedBy: by, updatedAt: now() });
    await logMove(ref, by, from, "approved");
  }
  await db.collection("ceoTasks").doc(task.id).update({ makeLive: { apk, by: me.name, at: now() }, updatedAt: now() });
  await ref.update({ ...choice, makeLiveRunning: true, updatedAt: now() });
  await ceoSay(ref, `🚀 Make Live started by ${me.name} (APK: ${apk === "none" ? "not needed" : apk === "now" ? "build now" : "next APK"}). Merge, checks, deploy and the live check run in queue order. If a step fails, the ticket stays Pending.`);
  try {
    await continueMakeLive(pid, me.name, true);
  } catch (err) {
    await ref.update({ makeLiveRunning: false, makeLiveError: String((err as Error)?.message ?? err).slice(0, 300) });
    await db.collection("ceoTasks").doc(task.id).update({ makeLive: FieldValue.delete() });
    throw err;
  }
  return { ok: true };
});

/**
 * Send back: the ticket goes back to Working (In Process) and Sarvi gets the owner's text as the change request.
 * A ticket without a Sarvi task just moves back and keeps the text as a comment.
 */
export const ticketSendBack = callable<{ id?: string; text?: string }>(async (req) => {
  const { ref, data, me, by } = await ticketFor(req, req.data.id, "status");
  // Sending Sarvi's work back = giving Sarvi work.
  if (isSarviTicket(data) ? !hasSarvi(me) : !isSuperRole(me)) fail("permission-denied", "ceoTicketDenied");
  const text = str(req.data.text, "ceoBadCommand", 3, 4000);
  const from = String(data.status);
  if (from !== "readyForApproval" && from !== "approved") fail("failed-precondition", "badStatusMove");
  const task = await ceoTaskOf(data);
  // DEV-000231: the send-back text would be taken as the answer to Sarvi's open question.
  if (!mayMessage(task, isMaster(me))) fail("permission-denied", "sarviMasterApproves");
  const move = async () => {
    await ref.update({ ...statusPatch("inProcess"), makeLiveRunning: false, makeLiveError: FieldValue.delete(), apkChoice: FieldValue.delete(), apkLater: FieldValue.delete(), updatedBy: by, updatedAt: now() });
    await logMove(ref, by, from, "inProcess");
  };
  await log(ref, by, { type: "comment", text: `Sent back: ${text}` });
  if (!task) {
    await move();
    return { ok: true };
  }
  const st = String((await db.collection("ceoTasks").doc(task.id).get()).get("status"));
  if (!["preview", "approved", "failed", "done"].includes(st)) fail("failed-precondition", "ceoBusy");
  // `changes` starts Sarvi on the same branch; the task leaves the deploy queue by itself (it is no longer approved).
  await taskAction(task.id, "changes", text, null, me.name);
  await db.collection("ceoTasks").doc(task.id).update({ makeLive: FieldValue.delete() });
  await move();
  await ceoSay(ref, "🤖 Sent back — working on these changes. A new preview will be posted here.");
  return { ok: true };
});

/** What the release needs next in a project — one step at a time, never two runner jobs at once. */
async function continueMakeLive(pid: string, byName: string, confirmSteps: boolean) {
  const snap = await db.collection("ceoTasks").where("projectId", "==", pid).where("status", "in", ["deploying", "releasing", "deployed", "approved"]).get();
  const docs = snap.docs.filter((d) => (d.get("kind") ?? "command") === "command");
  if (docs.some((d) => d.get("status") === "deploying" || d.get("status") === "releasing" || d.get("pending") || d.get("needsRunner") === true)) return;
  // 1. Merged tasks whose website is not live yet: ONE live run ships them all (the runner clears every pending one).
  const web = docs.find((d) => d.get("status") === "deployed" && d.get("webPending") === true);
  if (web) {
    await taskAction(web.id, "live", null, null, byName);
    return;
  }
  // 2. "Build now": the APK of a task that asked for it (the build covers the whole branch, so it includes every "later" one).
  const apk = docs.find((d) => d.get("status") === "deployed" && d.get("apkPending") === true && (d.get("makeLive") as { apk?: string } | undefined)?.apk === "now");
  if (apk) {
    await taskAction(apk.id, "apk", null, null, byName);
    return;
  }
  // 3. Approved tasks that asked for Make Live (a ticket on Hold is never deployed — the batch skips it).
  if (docs.some((d) => d.get("status") === "approved" && d.get("makeLive"))) await startDeployBatch(pid, byName, confirmSteps);
}

/** The latest error line of a task's chat — the reason shown on the ticket. A Master-only chat is not quoted there. */
async function lastReason(taskId: string, masterChat: boolean): Promise<string> {
  if (masterChat) return "Make Live did not finish. Master can see the reason in the Sarvi chat.";
  const ev = await db.collection("ceoTasks").doc(taskId).collection("events").orderBy("at", "desc").limit(10).get();
  const e = ev.docs.find((d) => d.get("error") === true);
  return String(e?.get("text") ?? "Make Live did not finish.").slice(0, 600);
}

/** Closes a Live ticket (automatic Closed after the APK choice). */
async function autoClose(ref: FirebaseFirestore.DocumentReference, why: string) {
  const t = (await ref.get()).data();
  if (!t || t.status !== "live") return;
  await ref.update({ ...statusPatch("closed"), apkLater: FieldValue.delete(), makeLiveRunning: false, updatedBy: CEO_PERSON, updatedAt: now() });
  await logMove(ref, CEO_PERSON, "live", "closed");
  await ceoSay(ref, `✔ Closed automatically — ${why}`);
}

/** A ticket that just went Live closes when its APK choice is settled: Not needed, nothing to build, or already built. */
export const onTicketMadeLive = onDocumentUpdated("tickets/{id}", async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after || after.status !== "live" || before.status === "live") return;
  const choice = after.apkChoice as ApkChoice | undefined;
  if (!choice) return; // an older ticket (or one moved by hand): the owner closes it as before
  const task = await ceoTaskOf(after);
  const toBuild = task ? (await db.collection("ceoTasks").doc(task.id).get()).get("apkPending") === true : false;
  if (choice === "none") await autoClose(event.data!.after.ref, "the APK is not needed.");
  else if (!toBuild) await autoClose(event.data!.after.ref, "there is no APK to build for this ticket.");
  // else: "Build now" closes when the build is done, "Later" when the next APK build includes it.
});

/** An APK was built: close every Live ticket of the project that was waiting for it (Build now + all "Later"). */
async function closeAfterApk(pid: string) {
  const live = await db.collection("tickets").where("status", "==", "live").get();
  for (const d of live.docs) {
    if (!(APK_CHOICES as readonly string[]).includes(String(d.get("apkChoice")))) continue;
    const task = await ceoTaskOf(d.data());
    if (!task || (await db.collection("ceoTasks").doc(task.id).get()).get("projectId") !== pid) continue;
    await autoClose(d.ref, "the APK was built.");
  }
}

/** Keeps a Make Live moving (next step), records a failure on the ticket, and closes tickets after an APK build. */
export const onCeoTaskMakeLive = onDocumentUpdated({ document: "ceoTasks/{id}" }, async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after) return;
  const pid = String(after.projectId ?? "");
  try {
    if (pid && after.apkUrl && after.apkUrl !== before.apkUrl) await closeAfterApk(pid);
    const ended = before.status === "deploying" || before.status === "releasing";
    if (!ended || before.status === after.status) return;
    const ticketRef = typeof after.ticketId === "string" && after.ticketId ? db.collection("tickets").doc(after.ticketId) : null;
    if (after.makeLive && ticketRef && before.status === "deploying" && (after.status === "failed" || after.status === "approved")) {
      // A step failed (conflict, checks, live check + rollback, or an unexpected error). The ticket stays Pending with the reason.
      const why = await lastReason(event.params.id, after.masterChat === true);
      await ticketRef.update({ makeLiveRunning: false, makeLiveError: why, updatedAt: now() });
      if (after.status === "approved") await event.data!.after.ref.update({ makeLive: FieldValue.delete() }); // no automatic retry loop
    }
    // A failed website step is not retried by itself, and a task sent back to "approved" by an unexpected error is not
    // restarted either (no loop). Everything else moves on to the next step.
    if (pid && after.status !== "approved" && !(before.status === "releasing" && after.status === "failed")) await continueMakeLive(pid, "Make Live", true);
  } catch (err) {
    logger.warn("make live step failed", { task: event.params.id, err });
  }
});
