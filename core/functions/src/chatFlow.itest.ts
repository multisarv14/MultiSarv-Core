/**
 * DEV-000239: ask → yes → change against the Firestore EMULATOR, with the real ticket callables and the real chat
 * trigger. Claude is not called: the test hands `propose` the action Claude would write. Run: `npm run test:chat-flow`.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith("demo-")) throw new Error("Emulator only (demo- project).");
delete process.env.SMTP_URL;

const { db, MASTER_EMAIL, now } = await import("./shared.js");
const { onSarviChatMessage, post, questionFor } = await import("./sarviChat.js");
const { propose, send } = await import("./chatChanges.js");
const { sarviReply, chatIdOf } = await import("./chat.js");
type ChatAction = import("./chatActions.js").ChatAction;

const OWNER = "owner-uid";
const me = { name: "Owner", email: MASTER_EMAIL, role: "master" as const, active: true, projects: {} };
const chat = db.collection("chats").doc(chatIdOf(OWNER, "ceo-agent"));
const sarvi = { uid: "ceo-agent", name: "Sarvi", email: "" };
const dev = { uid: "dev-uid", name: "Dev Person", email: "dev@example.com" };

async function ticket(id: string, status: string, assignedTo: object | null, extra: object = {}) {
  await db.collection("tickets").doc(id).set({ kind: "dev", number: 1, title: `Title ${id}`, description: "d", projectId: "multisarv", priority: "medium", module: null, status, assignedTo, raisedBy: { uid: OWNER, name: "Owner", email: MASTER_EMAIL }, createdAt: now(), updatedAt: now(), ...extra });
}
const get = async (id: string) => (await db.collection("tickets").doc(id).get()).data()!;
const comments = async (id: string) => (await db.collection("tickets").doc(id).collection("comments").get()).docs.map((d) => String(d.get("text") ?? ""));
const lastReply = async () => String((await chat.collection("messages").orderBy("at", "desc").limit(1).get()).docs[0].get("text"));

/** The owner writes in the chat; the real trigger answers. */
async function write(text: string, by = OWNER) {
  const ref = chat.collection("messages").doc();
  await ref.set({ by, text, attachment: null, at: now() });
  await onSarviChatMessage.run({ params: { chatId: chat.id, id: ref.id }, data: await ref.get() } as never);
  return lastReply();
}
/** What `converse` does once Claude wrote an ACTION line. */
async function ask(action: ChatAction) {
  await chat.collection("messages").add({ by: OWNER, text: "please do it", attachment: null, at: now() });
  await send(OWNER, await propose({ uid: OWNER, me }, action), (text) => sarviReply(OWNER, text));
  return lastReply();
}

test("chat changes against Firestore", { timeout: 120_000 }, async (t) => {
  await db.collection("admins").doc(OWNER).set(me);
  await db.collection("admins").doc(dev.uid).set({ name: dev.name, email: dev.email, role: "superAdmin", active: true, projects: {} });

  await t.test("comment: nothing before yes, 'no' cancels, 'हो' adds it", async () => {
    await ticket("DEV-000001", "inProcess", dev);
    const a: ChatAction = { type: "comment", id: "DEV-000001", text: "Please check the button" };
    assert.match(await ask(a), /Please confirm/);
    assert.equal((await comments("DEV-000001")).length, 0);
    assert.match(await write("no"), /Cancelled/);
    assert.equal((await comments("DEV-000001")).length, 0);
    await ask(a);
    assert.match(await write("हो"), /^Done/);
    assert.ok((await comments("DEV-000001")).some((c) => c.startsWith("Please check the button")));
  });

  await t.test("a yes counts only right after the question, and only once", async () => {
    await ticket("DEV-000002", "inProcess", dev);
    await ask({ type: "status", id: "DEV-000002", status: "hold", holdReason: "waitingYou" });
    await chat.collection("messages").add({ by: "ceo-agent", text: "something else", attachment: null, at: now() });
    await chat.collection("messages").add({ by: OWNER, text: "x", attachment: null, at: now() });
    // Not an answer to the question any more: it goes to Claude, which has no key here.
    assert.match(await write("yes"), /Claude key is not set/);
    assert.equal((await get("DEV-000002")).status, "inProcess");
    await ask({ type: "status", id: "DEV-000002", status: "hold", holdReason: "waitingYou" });
    assert.match(await write("yes"), /^Done/);
    assert.equal((await get("DEV-000002")).status, "hold");
    assert.doesNotMatch(await write("yes"), /^Done/);
  });

  await t.test("assign and unassign a normal ticket", async () => {
    await ticket("DEV-000003", "open", null);
    await ask({ type: "assign", id: "DEV-000003", assignee: "Dev Person" });
    await write("yes");
    assert.equal((await get("DEV-000003")).assignedTo.uid, dev.uid);
    await ask({ type: "assign", id: "DEV-000003", assignee: "none" });
    await write("yes");
    assert.equal((await get("DEV-000003")).assignedTo, null);
  });

  await t.test("Sarvi ticket: Hold stops the run, reassign keeps the work", async () => {
    await db.collection("ceoTasks").doc("task4").set({ status: "working", kind: "command" });
    await ticket("DEV-000004", "inProcess", sarvi, { ceoTaskId: "task4" });
    assert.match(await ask({ type: "status", id: "DEV-000004", status: "hold", holdReason: "waitingYou" }), /stops Sarvi's current run/);
    assert.match(await write("yes"), /^Done/);
    assert.equal((await get("DEV-000004")).status, "hold");
    assert.equal((await db.collection("ceoTasks").doc("task4").get()).get("stopRequested"), true);

    await db.collection("ceoTasks").doc("task5").set({ status: "preview", kind: "command" });
    await ticket("DEV-000005", "readyForApproval", sarvi, { ceoTaskId: "task5", uat: { tested: true } });
    await ask({ type: "assign", id: "DEV-000005", assignee: "me" });
    assert.match(await write("yes"), /^Done/);
    assert.equal((await get("DEV-000005")).assignedTo.uid, OWNER);
    const task = (await db.collection("ceoTasks").doc("task5").get()).data()!;
    assert.equal(task.status, "preview");
    assert.equal(task.pending, undefined);
  });

  await t.test("Sarvi ticket: approve, then take it out of the queue with Hold", async () => {
    await db.collection("ceoTasks").doc("task6").set({ status: "preview", kind: "command" });
    await ticket("DEV-000006", "readyForApproval", sarvi, { ceoTaskId: "task6", uat: { tested: true } });
    await ask({ type: "status", id: "DEV-000006", status: "approved" });
    assert.match(await write("yes"), /^Done/);
    assert.equal((await get("DEV-000006")).status, "approved");
    assert.equal((await db.collection("ceoTasks").doc("task6").get()).get("status"), "approved");
    assert.match(await ask({ type: "status", id: "DEV-000006", status: "hold", holdReason: "waitingYou" }), /out of the deploy queue/);
    assert.match(await write("yes"), /^Done/);
    const task = (await db.collection("ceoTasks").doc("task6").get()).data()!;
    assert.equal(task.status, "preview");
    assert.equal(task.pending, undefined);
  });

  await t.test("refused: anything that would start Sarvi's code work", async () => {
    await ticket("DEV-000007", "hold", sarvi, { ceoTaskId: "task4" });
    assert.match(await ask({ type: "status", id: "DEV-000007", status: "inProcess" }), /Nothing was changed/);
    await ticket("DEV-000008", "open", null);
    assert.match(await ask({ type: "assign", id: "DEV-000008", assignee: "sarvi" }), /Nothing was changed/);
    assert.equal((await db.collection("tickets").get()).size, 8);
    assert.equal((await db.collection("ceoTasks").get()).size, 3);
  });

  // DEV-000230. A second task of the project already waits for the runner, so Make Live queues behind it and this test
  // never starts a cloud job.
  const live = async (id: string) => {
    await chat.collection("messages").add({ by: OWNER, text: "live कर", attachment: null, at: now() });
    await post(OWNER, await questionFor({ uid: OWNER, me }, { type: "status", id, status: "live" }), (text) => sarviReply(OWNER, text));
    return lastReply();
  };
  const releaseTicket = async (id: string, taskId: string, project: string, extra: object = {}) => {
    await db.collection("ceoTasks").doc(`${taskId}-busy`).set({ status: "deployed", kind: "command", projectId: project, needsRunner: true });
    await db.collection("ceoTasks").doc(taskId).set({ status: "preview", kind: "command", projectId: project, ticketId: id, ...extra });
    await ticket(id, "readyForApproval", sarvi, { ceoTaskId: taskId, uat: { tested: true } });
  };
  const taskOf = async (id: string) => (await db.collection("ceoTasks").doc(id).get()).data()!;

  await t.test("Make Live: ticket list first; 'no' and 'ok' release nothing; one 'yes' starts it with the APK", async () => {
    await releaseTicket("DEV-000010", "task10", "p10");
    await db.collection("ceoTasks").doc("task11").set({ status: "approved", kind: "command", projectId: "p10", ticketId: "DEV-000011" });
    await ticket("DEV-000011", "approved", sarvi, { ceoTaskId: "task11" });
    for (const reply of ["no", "ok"]) {
      assert.match(await live("DEV-000010"), /1\. DEV-000010 Title DEV-000010\n2\. DEV-000011 Title DEV-000011/);
      await write(reply);
      assert.equal((await get("DEV-000010")).status, "readyForApproval");
      assert.equal((await taskOf("task10")).status, "preview");
    }
    await live("DEV-000010");
    assert.match(await write("yes"), /^Make Live started/);
    assert.equal((await get("DEV-000010")).status, "approved");
    assert.equal((await get("DEV-000010")).makeLiveRunning, true);
    assert.equal((await taskOf("task10")).status, "approved");
    assert.equal((await taskOf("task10")).makeLive.apk, "now");
  });

  await t.test("Make Live with manual steps needs a second yes", async () => {
    await releaseTicket("DEV-000012", "task12", "p12", { manualSteps: ["Run the data migration"] });
    await live("DEV-000012");
    assert.match(await write("yes"), /Run the data migration[\s\S]*Second question/);
    assert.equal((await taskOf("task12")).status, "preview");
    assert.match(await write("yes"), /^Make Live started/);
    assert.equal((await taskOf("task12")).status, "approved");
  });

  await t.test("another user gets the owner-only reply and changes nothing", async () => {
    await db.collection("admins").doc("other").set({ name: "Other", email: "o@example.com", role: "admin", active: true, sarviAccess: true, projects: {} });
    const other = db.collection("chats").doc(chatIdOf("other", "ceo-agent"));
    const ref = other.collection("messages").doc();
    await ref.set({ by: "other", text: "yes", attachment: null, at: now() });
    await onSarviChatMessage.run({ params: { chatId: other.id, id: ref.id }, data: await ref.get() } as never);
    assert.match(String((await other.collection("messages").orderBy("at", "desc").limit(1).get()).docs[0].get("text")), /owner only/);
  });
});
