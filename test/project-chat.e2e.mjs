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
