/**
 * DEV-000243: Add project with and without "Create chat group", against the Firestore and Storage EMULATORS, through
 * the real `createProject` callable. Run: `npm run test:project-chat`.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_STORAGE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith("demo-")) {
  throw new Error("Emulator only (demo- project).");
}
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: process.env.GCLOUD_PROJECT, storageBucket: `${process.env.GCLOUD_PROJECT}.appspot.com` });

const { db, MASTER_EMAIL } = await import("./shared.js");
const { createProject } = await import("./projectAdmin.js");
const { getStorage } = await import("firebase-admin/storage");

const OWNER = "owner-uid";
const LOGO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const create = (id: string, name: string, extra: object = {}) =>
  createProject.run({ auth: { uid: OWNER, token: { email: MASTER_EMAIL, superAdmin: true } }, data: { id, name, ...extra } } as never) as Promise<{ chatGroup?: string }>;
const groups = async () => (await db.collection("chats").where("type", "==", "group").get()).docs;

test("new project chat group", { timeout: 120_000 }, async (t) => {
  await db.collection("admins").doc(OWNER).set({ name: "Owner", email: MASTER_EMAIL, role: "master", active: true, projects: {} });
  for (const [uid, name] of [["pm", "Manager"], ["dev", "Developer"], ["out", "Outsider"]]) {
    await db.collection("admins").doc(uid).set({ name, email: `${uid}@example.com`, role: "admin", active: true, projects: {} });
  }
  const team = { manager: "pm", team: ["dev", "pm", OWNER] };

  await t.test("not ticked: project only", async () => {
    assert.equal((await create("alpha", "Alpha", team)).chatGroup, undefined);
    assert.ok((await db.collection("projects").doc("alpha").get()).exists);
    assert.equal((await groups()).length, 0);
  });

  await t.test("ticked: group with name, logo, creator, manager and team, each once", async () => {
    assert.equal((await create("beta", "Beta", { ...team, logo: LOGO, chatGroup: true })).chatGroup, "created");
    const [g] = await groups();
    assert.equal(g.get("name"), "Beta");
    assert.deepEqual([...g.get("members")].sort(), ["dev", OWNER, "pm"]);
    assert.deepEqual(g.get("admins"), [OWNER]);
    assert.match(g.get("photo"), new RegExp(`^chat/${g.id}/${OWNER}/group-photo-\\d+\\.png$`));
    assert.ok((await getStorage().bucket().file(g.get("photo")).exists())[0]);
  });

  await t.test("same name again (other case and spaces): no second group", async () => {
    assert.equal((await create("beta-two", "  BETA ", { chatGroup: true })).chatGroup, "exists");
    assert.ok((await db.collection("projects").doc("beta-two").get()).exists);
    assert.equal((await groups()).length, 1);
  });

  await t.test("no logo, no manager or team: group with the creator only", async () => {
    assert.equal((await create("gamma", "Gamma", { chatGroup: true })).chatGroup, "created");
    const g = (await groups()).find((d) => d.get("name") === "Gamma")!;
    assert.deepEqual(g.get("members"), [OWNER]);
    assert.equal(g.get("photo"), null);
  });
});
