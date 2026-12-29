// DEV-000235: core/firestore.rules — who may read and write what.
import { assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, setDoc, updateDoc } from "firebase/firestore";
import { after, before, test } from "node:test";
import { as, seed, setup } from "./setup.js";

let env;
const db = (uid) => as(env, uid).firestore();
const read = (uid, path) => getDoc(doc(db(uid), path));
const can = async (uids, path) => {
  for (const uid of uids) await assertSucceeds(read(uid, path));
};
const cannot = async (uids, path) => {
  for (const uid of uids) await assertFails(read(uid, path));
};

before(async () => {
  env = await setup();
  await env.clearFirestore();
  await seed(env, {
    "tickets/DEV-1": { kind: "dev", projectId: "noai", raisedBy: { uid: "boss" }, assignedTo: null },
    "tickets/DEV-1/comments/c1": { text: "x" },
    "tickets/DEV-1/chat/e1": { text: "x" },
    "tickets/DEV-2": { kind: "dev", projectId: "noai", raisedBy: { uid: "dev" }, assignedTo: null },
    "tickets/CLT-1": { kind: "client", projectId: "noai" },
    "ceoProjects/noai": { name: "NOAI" },
    "ceoTasks/t1": { projectId: "noai" },
    "ceoTasks/t2": { projectId: null },
    "chats/dev__lead": { members: ["dev", "lead"] },
    "chats/dev__lead/messages/m1": { text: "x" },
    "admins/dev/inbox/n1": { isRead: false, title: "x" },
    "projectKeys/noai": { key: "x" },
  });
});
after(() => env?.cleanup());

test("Dev ticket and its comments: only with permission for that ticket", async () => {
  for (const path of ["tickets/DEV-1", "tickets/DEV-1/comments/c1"]) {
    await can(["master", "boss", "lead"], path);
    await cannot([null, "dev", "sarvi", "other", "gone"], path);
  }
  await can(["dev"], "tickets/DEV-2"); // raised it
});

test("the Sarvi chat of a ticket: Master only, also for those who may see the ticket", async () => {
  await can(["master"], "tickets/DEV-1/chat/e1");
  await assertSucceeds(getDocs(collection(db("master"), "tickets/DEV-1/chat")));
  await cannot([null, "fake", "boss", "lead", "dev", "sarvi", "other", "gone"], "tickets/DEV-1/chat/e1");
  for (const uid of ["boss", "lead", "sarvi"]) await assertFails(getDocs(collection(db(uid), "tickets/DEV-1/chat")));
  await assertFails(setDoc(doc(db("master"), "tickets/DEV-1/chat/e2"), { text: "y" }));
});

test("Client ticket: module view and the ticket's project", async () => {
  await can(["master", "lead"], "tickets/CLT-1");
  await cannot([null, "dev", "other", "gone"], "tickets/CLT-1");
});

test("only Master lists all tickets", async () => {
  await assertSucceeds(getDocs(collection(db("master"), "tickets")));
  for (const uid of ["fake", "boss", "lead"]) await assertFails(getDocs(collection(db(uid), "tickets")));
});

test("Sarvi tasks: Sarvi access and the task's project; no project = Master only", async () => {
  await can(["master", "sarvi"], "ceoTasks/t1");
  await cannot([null, "boss", "lead", "fake", "gone"], "ceoTasks/t1");
  await can(["master"], "ceoTasks/t2");
  await cannot(["sarvi"], "ceoTasks/t2");
});

test("chat messages: members only", async () => {
  await can(["dev", "lead"], "chats/dev__lead/messages/m1");
  await cannot([null, "master", "boss"], "chats/dev__lead/messages/m1");
});

test("admins: own doc or super admin; nobody writes it from the app", async () => {
  await can(["dev", "boss"], "admins/dev");
  await cannot([null, "lead"], "admins/dev");
  for (const uid of ["dev", "boss", "master"]) await assertFails(updateDoc(doc(db(uid), "admins/dev"), { role: "superAdmin" }));
});

test("own notification: only 'read' can be changed", async () => {
  const notice = (uid) => doc(db(uid), "admins/dev/inbox/n1");
  await assertFails(updateDoc(notice("lead"), { isRead: true }));
  await assertFails(updateDoc(notice("dev"), { title: "y" }));
  await assertSucceeds(updateDoc(notice("dev"), { isRead: true }));
});

test("service account keys and unknown paths are closed to everyone", async () => {
  await cannot([null, "master", "boss"], "projectKeys/noai");
  await assertFails(setDoc(doc(db("master"), "anything/x"), { a: 1 }));
  await assertFails(setDoc(doc(db("master"), "tickets/DEV-9"), { kind: "dev", projectId: "noai" }));
});
