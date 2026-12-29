// DEV-000235: core/storage.rules — ticket attachments first, then chat, Drive and Sarvi files.
import { assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, getDoc } from "firebase/firestore";
import { deleteObject, getBytes, ref, uploadBytes } from "firebase/storage";
import { after, before, test } from "node:test";
import { as, seed, setup } from "./setup.js";

let env;
const file = (uid, path) => ref(as(env, uid).storage(), path);
const upload = (uid, path, contentType = "image/png", size = 4) => uploadBytes(file(uid, path), new Uint8Array(size), { contentType });

const ATTACHMENT = "tickets/DEV-1/lead/b1/a.png";

before(async () => {
  env = await setup();
  await env.clearFirestore();
  await env.clearStorage();
  await seed(env, {
    "tickets/DEV-1": { kind: "dev", projectId: "noai" },
    "chats/dev__lead": { members: ["dev", "lead"] },
    "driveItems/f1": { members: ["dev"] },
  });
  await env.withSecurityRulesDisabled(async (ctx) => {
    for (const path of [ATTACHMENT, "chat/dev__lead/dev/a.png", "drive/dev/f1/a.png", "ceo/sarvi/b1/a.png"]) {
      await uploadBytes(ref(ctx.storage(), path), new Uint8Array(4), { contentType: "image/png" });
    }
  });
});
after(() => env?.cleanup());

test("ticket attachment read: active users of the ticket's project", async () => {
  for (const uid of ["master", "lead"]) await assertSucceeds(getBytes(file(uid, ATTACHMENT)));
  for (const uid of [null, "other", "gone"]) await assertFails(getBytes(file(uid, ATTACHMENT)));
});

test("ticket attachment upload: own folder, existing ticket, allowed type and size", async () => {
  await assertSucceeds(upload("lead", "tickets/DEV-1/lead/b2/ok.png"));
  await assertFails(upload("other", "tickets/DEV-1/other/b2/x.png"));
  await assertFails(upload("gone", "tickets/DEV-1/gone/b2/x.png"));
  await assertFails(upload("lead", "tickets/DEV-1/dev/b2/x.png"));
  await assertFails(upload("lead", "tickets/DEV-404/lead/b2/x.png"));
  await assertFails(upload("lead", "tickets/DEV-1/lead/b2/x.html", "text/html"));
  await assertFails(upload("lead", "tickets/DEV-1/lead/b2/big.png", "image/png", 10 * 1024 * 1024 + 1));
});

test("ticket attachment cannot be deleted, or replaced by anyone but its uploader", async () => {
  for (const uid of ["lead", "master"]) await assertFails(deleteObject(file(uid, ATTACHMENT)));
  await assertFails(upload("master", ATTACHMENT));
});

// Two gaps in storage.rules today. `todo` = still run and reported, but not failing CI until the rules are changed
// (an access rule change needs the owner's yes). Remove `todo` with the fix.
test("ticket attachment read needs permission for that ticket", { todo: "DEV-000234" }, async () => {
  await assertFails(getDoc(doc(as(env, "dev").firestore(), "tickets/DEV-1"))); // cannot open the ticket …
  await assertFails(getBytes(file("dev", ATTACHMENT))); // … so must not read its file
});

test("ticket attachment cannot be replaced by its uploader", { todo: "create rule has no `resource == null`" }, async () => {
  await assertFails(upload("lead", ATTACHMENT));
});

test("chat file: members only", async () => {
  await assertSucceeds(getBytes(file("lead", "chat/dev__lead/dev/a.png")));
  await assertFails(getBytes(file("boss", "chat/dev__lead/dev/a.png")));
  await assertFails(upload("lead", "chat/dev__lead/dev/b.png"));
});

test("Drive file: people it is shared with and have Drive access, or super admin", async () => {
  await assertSucceeds(getBytes(file("boss", "drive/dev/f1/a.png")));
  await assertFails(getBytes(file("lead", "drive/dev/f1/a.png")));
  await assertFails(getBytes(file("dev", "drive/dev/f1/a.png"))); // shared, but no Drive module
});

test("Sarvi file: the uploader with Sarvi access, or Master", async () => {
  for (const uid of ["sarvi", "master"]) await assertSucceeds(getBytes(file(uid, "ceo/sarvi/b1/a.png")));
  for (const uid of [null, "boss", "fake", "lead"]) await assertFails(getBytes(file(uid, "ceo/sarvi/b1/a.png")));
});

test("unknown paths are closed", async () => {
  await assertFails(upload("master", "other/x.png"));
});
