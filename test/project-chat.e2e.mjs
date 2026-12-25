// DEV-000243: "Add project" with and without the chat group, as the web app reaches it: the Firebase client SDK signs in,
// calls `createProject` over HTTP and reads the group and its logo under the real security rules. Emulators only.
// The form itself is not rendered here. Run: `npm run test:project-chat-client`.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { deleteApp, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from "firebase/auth";
import { collection, connectFirestoreEmulator, getDocs, getFirestore, query, terminate, where } from "firebase/firestore";
import { connectFunctionsEmulator, getFunctions, httpsCallable } from "firebase/functions";
import { connectStorageEmulator, getDownloadURL, getStorage, ref } from "firebase/storage";

const projectId = process.env.GCLOUD_PROJECT;
if (!process.env.FIRESTORE_EMULATOR_HOST || !projectId?.startsWith("demo-")) throw new Error("Emulator only (demo- project).");

const require = createRequire(new URL("../core/functions/package.json", import.meta.url));
const admin = require("firebase-admin/app").initializeApp({ projectId });
const adminAuth = require("firebase-admin/auth").getAuth(admin);
const adminDb = require("firebase-admin/firestore").getFirestore(admin);

const LOGO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const PASSWORD = "emulator-only";

async function person(uid, name, claims = {}) {
  await adminAuth.createUser({ uid, email: `${uid}@example.com`, password: PASSWORD });
  await adminAuth.setCustomUserClaims(uid, claims);
  await adminDb.collection("admins").doc(uid).set({ name, email: `${uid}@example.com`, role: claims.superAdmin ? "superAdmin" : "admin", active: true, projects: {} });
}

const apps = [];
async function signedIn(uid) {
  const app = initializeApp({ apiKey: "demo", projectId, appId: "demo", storageBucket: `${projectId}.appspot.com` }, uid);
  const auth = getAuth(app);
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
  const functions = getFunctions(app, "asia-south1");
  connectFunctionsEmulator(functions, "127.0.0.1", 5001);
  const storage = getStorage(app);
  connectStorageEmulator(storage, "127.0.0.1", 9199);
  apps.push({ app, db });
  await signInWithEmailAndPassword(auth, `${uid}@example.com`, PASSWORD);
  return { db, storage, createProject: async (body) => (await httpsCallable(functions, "createProject")(body)).data };
}

/** The chat list query of the Chat page (`src/api/chat.ts` useChats). */
const chatsOf = async (who, uid) => (await getDocs(query(collection(who.db, "chats"), where("members", "array-contains", uid)))).docs;

/** What the Add project form sends; `chatGroup` only when the box is ticked. */
const form = (id, name, extra = {}) => ({
  id, name, client: "", tagline: "", description: "", status: "active", projectType: "marketplace", startDate: null, endDate: null,
  manager: "pm", team: ["dev"], accent: "#6366f1", region: "asia-south1", template: "marketplace", logo: LOGO, ...extra,
});

test("add project, as the web app calls it", { timeout: 180_000 }, async (t) => {
  t.after(() => Promise.all(apps.map(async ({ app, db }) => (await terminate(db), await deleteApp(app)))));
  await person("boss", "Boss", { superAdmin: true });
  await person("pm", "Manager");
  await person("dev", "Developer");
  await person("out", "Outsider");
  const [boss, pm, dev, out] = await Promise.all(["boss", "pm", "dev", "out"].map(signedIn));

  await t.test("without the checkbox: project saved, no chat group", async () => {
    assert.deepEqual(await boss.createProject(form("alpha", "Alpha")), { id: "alpha" });
    assert.ok((await adminDb.collection("projects").doc("alpha").get()).exists);
    assert.equal((await chatsOf(boss, "boss")).length, 0);
  });

  await t.test("with the checkbox: creator, manager and member see the group and load its logo", async () => {
    assert.deepEqual(await boss.createProject(form("beta", "Beta", { chatGroup: true })), { id: "beta", chatGroup: "created" });
    for (const [who, uid] of [[boss, "boss"], [pm, "pm"], [dev, "dev"]]) {
      const [g, ...rest] = await chatsOf(who, uid);
      assert.equal(rest.length, 0);
      assert.equal(g.get("name"), "Beta");
      assert.equal((await getDocs(collection(g.ref, "messages"))).docs[0].get("text"), 'Boss created group "Beta"');
      const res = await fetch(await getDownloadURL(ref(who.storage, g.get("photo"))));
      assert.equal(res.headers.get("content-type"), "image/png");
      assert.deepEqual(Buffer.from(await res.arrayBuffer()), Buffer.from(LOGO.split(",")[1], "base64"));
    }
    const [g] = await chatsOf(boss, "boss");
    assert.equal((await chatsOf(out, "out")).length, 0);
    await assert.rejects(getDownloadURL(ref(out.storage, g.get("photo"))));
  });

  await t.test("same name with the checkbox: project saved, no second group", async () => {
    assert.deepEqual(await boss.createProject(form("beta-two", "beta", { chatGroup: true })), { id: "beta-two", chatGroup: "exists" });
    assert.equal((await chatsOf(boss, "boss")).length, 1);
  });
});

// DEV-000245: an existing group linked to a project. Runs after the test above and uses its projects (alpha, beta, beta-two).
test("link, change and remove a project's chat group", { timeout: 180_000 }, async (t) => {
  const clients = [];
  t.after(() => Promise.all(clients.map(async ({ app, db }) => (await terminate(db), await deleteApp(app)))));
  async function client(uid) {
    const app = initializeApp({ apiKey: "demo", projectId, appId: "demo" }, `link-${uid}`);
    const auth = getAuth(app);
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    const db = getFirestore(app);
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
    const functions = getFunctions(app, "asia-south1");
    connectFunctionsEmulator(functions, "127.0.0.1", 5001);
    clients.push({ app, db });
    await signInWithEmailAndPassword(auth, `${uid}@example.com`, PASSWORD);
    const call = (name) => async (body) => (await httpsCallable(functions, name)(body)).data;
    return { get: call("projectChatGroup"), set: call("setProjectChatGroup"), group: call("createChatGroup"), remove: call("removeProject"), overview: call("regOverview") };
  }
  await adminDb.collection("admins").doc("pm").update({ projects: { alpha: ["dashboard"] } });
  const [boss, pm, dev] = await Promise.all(["boss", "pm", "dev"].map(client));

  const linkedOf = async (id) => (await boss.get({ id })).linked?.chatId ?? null;
  const chat = async (chatId) => (await adminDb.collection("chats").doc(chatId).get()).data();
  const project = async (id) => (await adminDb.collection("projects").doc(id).get()).data();
  const messages = async (chatId) => (await adminDb.collection("chats").doc(chatId).collection("messages").get()).size;
  const refused = (promise, key) => assert.rejects(promise, (e) => e.message.includes(`core.err.${key}`));

  const beta = (await project("beta")).chatGroupId;
  const first = (await boss.group({ name: "Al pha", members: ["dev"] })).chatId;
  const second = (await boss.group({ name: "Second", members: ["pm"] })).chatId;
  const notMine = (await dev.group({ name: "Not the boss's", members: ["pm"] })).chatId;

  await t.test("a group made with a new project is already linked to it", async () => {
    assert.equal(await linkedOf("beta"), beta);
    assert.equal((await chat(beta)).projectId, "beta");
  });

  await t.test("options: only my groups; another project's group is marked and refused", async () => {
    const { linked, options } = await boss.get({ id: "alpha" });
    assert.equal(linked, null);
    assert.deepEqual(options.map((o) => [o.name, o.taken, o.takenBy]), [["Al pha", false, null], ["Beta", true, "Beta"], ["Second", false, null]]);
    await refused(boss.set({ id: "alpha", chatId: beta }), "chatGroupTaken");
    await refused(boss.set({ id: "alpha", chatId: notMine }), "chatDenied");
    await refused(boss.set({ id: "alpha" }), "chatDenied");
    assert.equal((await project("alpha")).chatGroupId, undefined);
  });

  await t.test("link", async () => {
    await boss.set({ id: "alpha", chatId: first });
    assert.deepEqual((await boss.get({ id: "alpha" })).linked, { chatId: first, name: "Al pha", member: true });
    assert.equal((await chat(first)).projectId, "alpha");
  });

  await t.test("project access without super admin: sees the link, no list, cannot change it", async () => {
    assert.deepEqual(await pm.get({ id: "alpha" }), { linked: { chatId: first, name: "Al pha", member: false } });
    await assert.rejects(pm.set({ id: "alpha", chatId: null }), { code: "functions/permission-denied" });
    await assert.rejects(dev.get({ id: "alpha" }), { code: "functions/permission-denied" });
  });

  await t.test("change: the new group is linked, the old one is free and untouched", async () => {
    const before = await chat(first);
    const count = await messages(first);
    await boss.set({ id: "alpha", chatId: second });
    assert.equal(await linkedOf("alpha"), second);
    const old = await chat(first);
    assert.equal(old.projectId, undefined);
    assert.deepEqual([old.name, old.members, await messages(first)], [before.name, before.members, count]);
  });

  await t.test("remove: the link goes, the group and its messages stay", async () => {
    const count = await messages(second);
    await boss.set({ id: "alpha", chatId: null });
    assert.equal(await linkedOf("alpha"), null);
    assert.equal((await project("alpha")).chatGroupId, undefined);
    const kept = await chat(second);
    assert.equal(kept.projectId, undefined);
    assert.deepEqual([...kept.members].sort(), ["boss", "pm"]);
    assert.equal(await messages(second), count);
    assert.ok(count > 0);
  });

  await t.test("two projects take the same group at once: only one gets it", async () => {
    const results = await Promise.allSettled([boss.set({ id: "alpha", chatId: second }), boss.set({ id: "beta-two", chatId: second })]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    const holders = [(await project("alpha")).chatGroupId, (await project("beta-two")).chatGroupId].filter((c) => c === second);
    assert.equal(holders.length, 1);
    await boss.set({ id: "alpha", chatId: null });
    await boss.set({ id: "beta-two", chatId: null });
  });

  await t.test("a removed project does not keep its group taken", async () => {
    await boss.set({ id: "beta-two", chatId: first });
    await boss.remove({ id: "beta-two" });
    await boss.set({ id: "alpha", chatId: first });
    assert.equal(await linkedOf("alpha"), first);
    await boss.set({ id: "alpha", chatId: null });
  });

  await t.test("create from the edit form: made, linked, never twice", async () => {
    // "Al pha" is another name than "Alpha" for the duplicate check, so a new group is made.
    assert.deepEqual(await boss.set({ id: "alpha", create: true }), { chatGroup: "created" });
    const made = await linkedOf("alpha");
    assert.equal((await chat(made)).name, "Alpha");
    assert.equal((await chat(made)).projectId, "alpha");
    await refused(boss.set({ id: "alpha", create: true }), "chatGroupAlready");
    await boss.set({ id: "alpha", chatId: null });
    assert.deepEqual(await boss.set({ id: "alpha", create: true }), { chatGroup: "exists" });
    assert.equal(await linkedOf("alpha"), null);
  });

  await t.test("Registry checklist: the chat group item follows link, change and remove", async () => {
    const overview = async () => (await boss.overview({})).checklist;
    const item = async (id) => (await overview()).find((r) => r.id === id).chatGroup;
    assert.equal(await item("alpha"), false);
    assert.equal(await item("beta"), true);
    assert.equal(await item("multisarv"), null);
    await boss.set({ id: "alpha", chatId: first });
    assert.equal(await item("alpha"), true);
    await boss.set({ id: "alpha", chatId: second });
    assert.equal(await item("alpha"), true);
    await boss.set({ id: "alpha", chatId: null });
    assert.equal(await item("alpha"), false);
    // A pointer the group does not return does not count.
    await adminDb.collection("projects").doc("alpha").update({ chatGroupId: beta });
    assert.equal(await item("alpha"), false);
    await boss.set({ id: "alpha", chatId: null });
    assert.equal(await item("beta"), true);
  });

  await t.test("built-in project (NOAI): linked through its overview doc", async () => {
    await boss.set({ id: "noai", chatId: first });
    assert.equal(await linkedOf("noai"), first);
    assert.equal((await project("noai")).builtIn, true);
    await boss.set({ id: "noai", chatId: null });
    assert.equal(await linkedOf("noai"), null);
  });
});
