/**
 * DEV-000246: talk → yes → ticket against the Firestore EMULATOR, with the real callable. Claude and GitHub are not
 * called: the user is not Master (no conversation) and the task starts "after reset". Run: `npm run test:discuss`.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith("demo-")) throw new Error("Emulator only (demo- project).");
delete process.env.SMTP_URL;

const { db, now } = await import("./shared.js");
const { ceoDiscuss } = await import("./ceoDiscuss.js");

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
  });
});
