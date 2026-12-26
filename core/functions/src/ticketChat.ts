/**
 * A Dev ticket raised from a Sarvi chat (`sarviChat`) has ONE chat: its comment thread. The Sarvi page and the ticket
 * page (web and app) both draw that thread, so everything said in a Sarvi task of such a ticket — the talk, the work
 * updates and the attached files — is copied into it. Tickets without the flag (all older ones) are not touched.
 */
import { logger } from "firebase-functions";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { getStorage } from "firebase-admin/storage";

import { db } from "./shared.js";
import { CEO_PERSON } from "./tickets.js";

type Data = FirebaseFirestore.DocumentData;
type CeoFile = { path: string; name: string; type: string; size: number };

/** Buttons pressed on the Sarvi page are events without a text of their own. */
const ACTION_TEXT: Record<string, string> = {
  approve: "Approved — deploy",
  deployApproved: "Deploy approved",
  reject: "Discarded",
  apk: "Asked for production APK",
  live: "Asked to make web live",
};

async function textOf(e: Data): Promise<string> {
  const action = String(e.action ?? "");
  const text = String(e.text ?? "");
  if (action === "pick") return `Project: ${(await db.collection("ceoProjects").doc(String(e.projectId)).get()).get("name") ?? e.projectId}`;
  if (action === "discardFile") return `Discard file: ${text}`;
  return [text || ACTION_TEXT[action] || action, e.link].filter(Boolean).join("\n\n");
}

/** Who typed it: the ticket's raiser, else the Core user of that name. */
async function sender(ticket: Data, name: string) {
  const raised = ticket.raisedBy as { uid: string; name: string };
  if (!name || name === raised.name) return { uid: raised.uid, name: raised.name, email: "" };
  const found = await db.collection("admins").where("name", "==", name).limit(1).get();
  return { uid: found.docs[0]?.id ?? "", name, email: "" };
}

/**
 * The file as a ticket attachment (`ceo/{uid}/{batch}/{file}` → `tickets/{id}/{uid}/{batch}/{file}`), so everyone who
 * may open the ticket can open it. Null when it could not be copied.
 */
async function attach(ticketId: string, f: CeoFile): Promise<CeoFile | null> {
  const path = `tickets/${ticketId}/${f.path.replace(/^ceo\//, "")}`;
  try {
    const bucket = getStorage().bucket();
    await bucket.file(f.path).copy(bucket.file(path));
    return { path, name: f.name, type: f.type, size: f.size };
  } catch (err) {
    logger.warn("sarvi chat file not copied", { ticketId, path: f.path, err });
    return null;
  }
}

/** One task event → one ticket comment. The comment id comes from the event id, so copying twice changes nothing. */
async function copyEvent(ticket: FirebaseFirestore.DocumentSnapshot, event: FirebaseFirestore.DocumentSnapshot) {
  const e = event.data();
  // `mirrored`: it came from a ticket comment. `command`: the ticket's own title and description.
  if (!e || e.mirrored === true || e.command === true) return;
  const source = (e.files ?? []) as CeoFile[];
  const copied = await Promise.all(source.map((f) => attach(ticket.id, f)));
  const files = copied.filter((f) => !!f);
  const missing = source.filter((_, i) => !copied[i]).map((f) => `📎 ${f.name} (file could not be copied)`);
  const text = [await textOf(e), ...missing].filter(Boolean).join("\n");
  if (!text && !files.length) return;
  const you = e.role === "you";
  await ticket.ref
    .collection("comments")
    .doc(`ev-${event.id}`)
    .set({
      type: "comment",
      text,
      mentions: [],
      ...(files.length && { files }),
      by: you ? await sender(ticket.data()!, String(e.byName ?? "")) : CEO_PERSON,
      // No "Comment added" mail (activityMail.ts) except for a new instruction the user typed, as before.
      fromChat: !(you && e.discuss !== true && (!e.action || e.action === "changes")),
      at: e.at,
    });
}

/** Everything already said in the task, when its ticket is raised. */
export async function copyTaskChat(ticket: FirebaseFirestore.DocumentReference, taskId: string) {
  const [snap, events] = await Promise.all([ticket.get(), db.collection("ceoTasks").doc(taskId).collection("events").orderBy("at").get()]);
  for (const e of events.docs) await copyEvent(snap, e);
}

/** Everything said afterwards — by the user, the server or the runner. */
export async function onTaskEvent(taskId: string, event: FirebaseFirestore.DocumentSnapshot) {
  const ticketId = (await db.collection("ceoTasks").doc(taskId).get()).get("ticketId");
  if (typeof ticketId !== "string" || !ticketId) return;
  const ticket = await db.collection("tickets").doc(ticketId).get();
  if (ticket.get("sarviChat") === true) await copyEvent(ticket, event);
}

export const onCeoEventTicketChat = onDocumentCreated("ceoTasks/{id}/events/{eventId}", async (event) => {
  if (event.data) await onTaskEvent(event.params.id, event.data);
});
