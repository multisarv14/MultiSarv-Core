/**
 * DEV-000246: talk → yes → ticket against the Firestore EMULATOR, with the real callable. Claude and GitHub are not
 * called: Claude is a stand-in and the task starts "after reset". The user has Sarvi access but is not Master.
 * Run: `npm run test:discuss`.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith("demo-")) throw new Error("Emulator only (demo- project).");
delete process.env.SMTP_URL;
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: process.env.GCLOUD_PROJECT, storageBucket: `${process.env.GCLOUD_PROJECT}.appspot.com` });

const { db, now } = await import("./shared.js");
const { ceoDiscuss, claude } = await import("./ceoDiscuss.js");
const { onTaskEvent } = await import("./ticketChat.js");
const { getStorage } = await import("firebase-admin/storage");

/** What the `onCeoEventTicketChat` trigger does (triggers do not run in this emulator). */
const fire = async (task: FirebaseFirestore.DocumentReference) => {
  for (const e of (await task.collection("events").get()).docs) await onTaskEvent(task.id, e);
};

/** What Claude was asked. The stand-in proposes work for "Add …" / "Make …" and only talks otherwise. */
const asked: { system: string; prompt: string }[] = [];
claude.readKey = async () => ({ key: "test-key", subscription: false });
claude.ask = async ({ system, prompt }) => {
  asked.push({ system, prompt });
  const said = [...prompt.matchAll(/^User: (.*)$/gm)].at(-1)?.[1] ?? "";
  const projectId = /selected the project "([^"]+)"/.exec(system)?.[1] ?? null;
  return /^(Add|Make) /.test(said) ? `PROPOSAL: ${JSON.stringify({ projectId, task: said })}` : "Happy to talk it through.";
};

const UID = "dev-uid";
const chatId = "chat-0001-test";

const say = (text: string, projectId: string | null = null) =>
  ceoDiscuss.run({ auth: { uid: UID, token: { superAdmin: true } }, data: { chatId, text, projectId, startAfterReset: true }, rawRequest: {}, acceptsStreaming: false } as never) as Promise<{ reply: string; asked: boolean; ready: boolean; taskId?: string }>;
const count = async (c: string) => (await db.collection(c).get()).size;
const nothingMade = async () => assert.deepEqual([await count("tickets"), await count("ceoTasks")], [0, 0]);

test("Sarvi page chat against Firestore", { timeout: 120_000 }, async (t) => {
  await db.collection("admins").doc(UID).set({ name: "Dev Person", email: "dev@example.com", role: "superAdmin", active: true, sarviAccess: true, projects: {} });
  await db.collection("ceoProjects").doc("multisarv").set({ name: "MultiSarv Core" });
  await db.collection("ceoSettings").doc("claude").set({ hasKey: true });
  await db.collection("ceoSettings").doc("usage").set({ fiveHour: { resetsAt: new Date(Date.now() + 3_600_000), utilization: 0.99 }, updatedAt: now() });

  await t.test("greetings, questions and a bare yes make nothing", async () => {
    for (const text of ["hi", "namaskar", "what is open today?", "yes"]) {
      const r = await say(text);
      if (text !== "yes") assert.equal(r.asked, false, text);
      await nothingMade();
    }
    await say("no");
  });

  await t.test("a user who is not Master gets the conversation, with only their own data", async () => {
    // Project Access: this user has MultiSarv only, so another project's ticket never reaches Claude, even by id.
    const me = db.collection("admins").doc(UID);
    const hidden = db.collection("tickets").doc("DEV-000900");
    await me.update({ projectAccess: ["multisarv"] });
    await hidden.set({ kind: "dev", projectId: "other", title: "HIDDEN-TITLE", status: "open", createdAt: now() });
    asked.length = 0;
    assert.equal((await say("how is DEV-000900 going?")).reply, "Happy to talk it through.");
    assert.equal(asked.length, 1);
    assert.match(asked[0].system, /talking with Dev Person/);
    assert.match(asked[0].prompt, /TICKET DEV-000900: not found, or this user has no access/);
    assert.doesNotMatch(asked[0].prompt, /HIDDEN-TITLE/);
    await hidden.delete();
  });

  await t.test("without Sarvi access there is no conversation and no Claude call", async () => {
    await db.collection("admins").doc("plain-uid").set({ name: "Plain", email: "plain@example.com", role: "admin", active: true, projects: {} });
    asked.length = 0;
    await assert.rejects(
      ceoDiscuss.run({ auth: { uid: "plain-uid", token: {} }, data: { chatId, text: "hi" }, rawRequest: {}, acceptsStreaming: false } as never) as Promise<unknown>,
      { code: "permission-denied" },
    );
    assert.equal(asked.length, 0);
  });

  await t.test("a request is only asked about; 'ok' is not a yes; 'no' drops it", async () => {
    const r = await say("Add a search box on the projects page", "multisarv");
    assert.match(r.reply, /Project: MultiSarv Core[\s\S]*Shall I create/);
    assert.equal(r.asked, true);
    await nothingMade();
    await say("ok", "multisarv");
    assert.equal((await say("yes", "multisarv")).taskId, undefined);
    await nothingMade();
    await say("no");
    await nothingMade();
  });

  await t.test("without a project Sarvi asks which one; then one yes makes one ticket", async () => {
    const r = await say("Add a search box on the projects page");
    assert.match(r.reply, /Which project/);
    assert.equal(r.ready, false);
    assert.match((await say("yes")).reply, /Which project/);
    // Naming the project keeps the work and asks again.
    assert.match((await say("MultiSarv Core")).reply, /Project: MultiSarv Core\nWork: Add a search box/);
    await nothingMade();
    const both = await Promise.allSettled([say("yes", "multisarv"), say("yes", "multisarv")]);
    assert.equal(both.filter((x) => x.status === "fulfilled" && x.value.taskId).length, 1);
    assert.deepEqual([await count("tickets"), await count("ceoTasks")], [1, 1]);
    const ticket = (await db.collection("tickets").get()).docs[0];
    assert.equal(ticket.get("description"), "Add a search box on the projects page");

    // The whole chat is in the new ticket: every message of the task, in order, with sender and time.
    assert.equal(ticket.get("sarviChat"), true);
    const taskRef = db.collection("ceoTasks").doc(ticket.get("ceoTaskId"));
    const events = (await taskRef.collection("events").orderBy("at").get()).docs;
    const thread = (await ticket.ref.collection("comments").orderBy("at").get()).docs;
    const copied = thread.filter((c) => c.id.startsWith("ev-"));
    assert.deepEqual(
      copied.map((c) => [c.id, c.get("text"), c.get("by.name") === "Dev Person" ? "you" : "other", c.get("at").toMillis()]),
      events.map((e) => [`ev-${e.id}`, e.get("text"), e.get("role") === "you" ? "you" : "other", e.get("at").toMillis()]),
    );
    const talk = copied.map((c) => String(c.get("text"))).slice(0, copied.findIndex((c) => c.get("text") === "yes" && c.get("by.uid") === UID && /Shall I create/.test(copied[copied.indexOf(c) - 1].get("text"))) + 1);
    assert.equal(talk[0], "hi");
    assert.equal(talk.at(-1), "yes");
    // More than the part Claude reads is kept, and the work updates come after the chat.
    assert.ok(talk.length > 20, `only ${talk.length} messages`);
    assert.ok(thread.length > copied.length);
    // Running the trigger over the same events again adds nothing.
    await fire(taskRef);
    assert.equal((await ticket.ref.collection("comments").get()).size, thread.length);
    await say("yes", "multisarv");
    assert.equal(await count("ceoTasks"), 1);
  });

  await t.test("an existing task's chat: nothing starts until the yes", async () => {
    const task = (await db.collection("ceoTasks").get()).docs[0].ref;
    await task.update({ status: "preview", needsRunner: false, pending: null });
    const talk = (text: string) =>
      ceoDiscuss.run({ auth: { uid: UID, token: { superAdmin: true } }, data: { taskId: task.id, text, startAfterReset: true }, rawRequest: {}, acceptsStreaming: false } as never) as Promise<{ asked: boolean; started: boolean }>;
    const idle = async () => assert.deepEqual([(await task.get()).get("status"), (await task.get()).get("pending")], ["preview", null]);

    assert.equal((await talk("thanks")).asked, false);
    assert.equal((await talk("why is the box grey?")).asked, false);
    assert.equal((await talk("Make the search box wider")).asked, true);
    await idle();
    await talk("ok");
    await idle();
    assert.equal((await talk("yes")).started, false);
    await idle();

    // A yes after something else was posted does not start the old question.
    await talk("Make the search box wider");
    await task.collection("events").add({ role: "system", text: "something else", at: new Date() });
    assert.equal((await talk("yes")).started, false);
    await idle();

    await talk("Make the search box wider");
    assert.equal((await talk("yes")).started, true);
    const after = (await task.get()).data()!;
    assert.deepEqual([after.status, after.pending.action, after.pending.text], ["waitingLimit", "changes", "Make the search box wider"]);
    assert.equal(await count("tickets"), 1);

    // Later talk and work updates are on the ticket too, each once.
    const ticket = (await db.collection("tickets").get()).docs[0].ref;
    await task.collection("events").add({ role: "ceo", text: "Done: the search box is wider.", at: new Date() });
    await task.collection("events").add({ role: "you", action: "approve", text: null, byName: "Dev Person", at: new Date() });
    await fire(task);
    const said = (await ticket.collection("comments").get()).docs.map((d) => String(d.get("text")));
    for (const text of ["why is the box grey?", "Make the search box wider", "yes", "something else", "Done: the search box is wider.", "Approved — deploy"]) assert.ok(said.includes(text), text);
    assert.equal(said.filter((x) => x === "thanks").length, 1);
  });

  await t.test("an attachment becomes a ticket attachment; a text already on the ticket is not copied back", async () => {
    const task = (await db.collection("ceoTasks").get()).docs[0].ref;
    const ticket = (await db.collection("tickets").get()).docs[0].ref;
    const path = `ceo/${UID}/batch123/note.txt`;
    await getStorage().bucket().file(path).save("hello");
    const event = await task.collection("events").add({ role: "you", text: "see file", byName: "Dev Person", files: [{ path, name: "note.txt", type: "text/plain", size: 5 }], at: new Date() });
    const own = await task.collection("events").add({ role: "you", text: "from the ticket", mirrored: true, at: new Date() });
    await fire(task);
    const comment = await ticket.collection("comments").doc(`ev-${event.id}`).get();
    const copy = `tickets/${ticket.id}/${UID}/batch123/note.txt`;
    assert.deepEqual(comment.get("files"), [{ path: copy, name: "note.txt", type: "text/plain", size: 5 }]);
    assert.equal((await getStorage().bucket().file(copy).download())[0].toString(), "hello");
    assert.equal((await ticket.collection("comments").doc(`ev-${own.id}`).get()).exists, false);
  });

  await t.test("a ticket that was not raised from a chat gets no talk copied", async () => {
    const task = (await db.collection("ceoTasks").get()).docs[0].ref;
    const ticket = (await db.collection("tickets").get()).docs[0].ref;
    await ticket.update({ sarviChat: false });
    await task.update({ status: "preview", needsRunner: false, pending: null });
    const before = (await ticket.collection("comments").get()).size;
    await ceoDiscuss.run({ auth: { uid: UID, token: { superAdmin: true } }, data: { taskId: task.id, text: "is this old one done?" }, rawRequest: {}, acceptsStreaming: false } as never);
    await fire(task);
    assert.equal((await ticket.collection("comments").get()).size, before);
  });
});
