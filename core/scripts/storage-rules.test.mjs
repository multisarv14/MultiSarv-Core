// DEV-000234: the Storage rule for ticket attachments must give the same answer as the server's `ticketVisibleTo`.
// Also the release gate: `storage.predeploy` in `firebase.json` runs this, so a failure stops the Storage rules deploy.
// Needs Java 25+ (the gate picks `JAVA_HOME_25_X64` when set) and a functions build (`npm --prefix functions run build`). Local emulator only. Run from `core/`:
//   firebase emulators:exec --project demo-rules --config firebase.rulestest.json --only firestore,storage "node scripts/storage-rules.test.mjs"
const P = "demo-rules", B = `${P}.appspot.com`;
process.env.GCLOUD_PROJECT = P;
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: P, storageBucket: B });
// The admin SDK below must only ever reach the emulator.
if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Run inside `firebase emulators:exec` (see the command above).");
const { ticketVisibleTo } = await import("../functions/lib/tickets.js");
// The user doc is read the way the server reads it: a 'master' without the Master email is a super admin.
const { loadAdmin } = await import("../functions/lib/shared.js");

const FS = `http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents`;
const ST = `http://127.0.0.1:9199/v0/b/${B}/o`;
const val = (v) =>
  v === null ? { nullValue: null }
  : typeof v === "boolean" ? { booleanValue: v }
  : typeof v === "string" ? { stringValue: v }
  : Array.isArray(v) ? { arrayValue: { values: v.map(val) } }
  : { mapValue: { fields: fields(v) } };
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)]));
const seed = async (path, data) => {
  const r = await fetch(`${FS}/${path}`, { method: "PATCH", headers: { Authorization: "Bearer owner" }, body: JSON.stringify({ fields: fields(data) }) });
  if (!r.ok) throw new Error(`seed ${path}: ${r.status} ${await r.text()}`);
};
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const token = (uid) => {
  const t = Math.floor(Date.now() / 1000);
  return `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub: uid, user_id: uid, aud: P, iss: `https://securetoken.google.com/${P}`, iat: t, exp: t + 3600, firebase: { sign_in_provider: "password" } })}.`;
};
const auth = (uid) => (uid ? { Authorization: `Firebase ${token(uid)}` } : {});
const put = async (headers, path) => (await fetch(`${ST}?name=${encodeURIComponent(path)}`, { method: "POST", headers: { ...headers, "Content-Type": "text/plain" }, body: "hello" })).status;
const get = async (uid, path) => (await fetch(`${ST}/${encodeURIComponent(path)}?alt=media`, { headers: auth(uid) })).status;

// Tickets: kind x project x my relation.
const relations = {
  raised: { raisedBy: { uid: "me" }, assignedTo: null },
  assigned: { raisedBy: { uid: "x" }, assignedTo: { uid: "me" } },
  other: { raisedBy: { uid: "x" }, assignedTo: { uid: "y" } },
  none: {},
};
const tickets = [];
let n = 1;
for (const kind of ["dev", "client"])
  for (const projectId of ["multisarv", "p2"])
    for (const [rel, r] of Object.entries(relations)) {
      const id = `${kind === "dev" ? "DEV" : "CLT"}-${String(n++).padStart(6, "0")}`;
      await seed(`tickets/${id}`, { kind, projectId, ...r });
      const file = `tickets/${id}/x/batch123/a.txt`;
      if ((await put({ Authorization: "Bearer owner" }, file)) !== 200) throw new Error(`seed file ${id}`);
      tickets.push({ id, kind, projectId, rel, file });
    }

const modules = {
  none: {},
  devView: { devTickets: ["view"] },
  clientView: { clientTickets: ["view"] },
  assign: { devTickets: ["view", "assign"], clientTickets: ["view"] },
  assignOnly: { devTickets: ["assign"] },
};
let pairs = 0, allowed = 0, uploads = 0, k = 0;
const diffs = [];
const same = (label, status, want) => {
  if (want ? status !== 200 : status !== 401 && status !== 403) diffs.push(`${label}: expected ${want ? "allow" : "deny"}, rules answered ${status}`);
};
// [role, email]: the Master account, and 'master' docs that are not it.
const accounts = [
  ["master", "r@multisarv.com"],
  ["master", "R@Multisarv.com"],
  ["master", "other@multisarv.com"],
  ["master", undefined],
  ["superAdmin", "other@multisarv.com"],
  ["admin", "other@multisarv.com"],
];
for (const [role, email] of accounts)
  for (const projectAccess of [undefined, [], ["multisarv"], ["p2"]])
    for (const projects of [{}, { p2: ["users"] }])
      for (const [m, mods] of Object.entries(modules))
        for (const active of [true, false]) {
          await seed("admins/me", { role, active, modules: mods, projects, ...(email && { email }), ...(projectAccess && { projectAccess }) });
          const me = await loadAdmin("me");
          const label = JSON.stringify({ role, email, projectAccess, projects: Object.keys(projects), m, active });
          for (const t of tickets) {
            const want = active && (await ticketVisibleTo(t.id, "me", me));
            same(`read ${t.kind}/${t.projectId}/${t.rel} ${label}`, await get("me", t.file), want);
            pairs++;
            if (want) allowed++;
            // Upload follows the same answer (checked on every 7th pair to keep the run short).
            if (pairs % 7 === 0) {
              same(`upload ${t.kind}/${t.projectId}/${t.rel} ${label}`, await put(auth("me"), `tickets/${t.id}/me/batch123/u${k++}.txt`), want);
              uploads++;
            }
          }
        }

// Fixed expectations, so a server bug cannot hide a rules bug: a 'master' without the Master email stays
// inside its Project Access, the Master account does not. tickets[0] is in project "multisarv".
for (const [email, want] of [["other@multisarv.com", false], [undefined, false], ["r@multisarv.com", true]]) {
  await seed("admins/me", { role: "master", active: true, projectAccess: ["p2"], ...(email && { email }) });
  same(`master doc, email ${email}, other project: read`, await get("me", tickets[0].file), want);
  same(`master doc, email ${email}, other project: upload`, await put(auth("me"), `tickets/${tickets[0].id}/me/batch123/m${k++}.txt`), want);
}

await seed("admins/me", { role: "superAdmin", active: true });
same("signed out", await get(null, tickets[0].file), false);
same("no admins doc", await get("stranger", tickets[0].file), false);
same("another user's folder", await put(auth("me"), `tickets/${tickets[0].id}/x/batch123/z.txt`), false);
same("missing ticket", await put(auth("me"), "tickets/DEV-999999/me/batch123/z.txt"), false);
same("own folder, super admin", await put(auth("me"), `tickets/${tickets[0].id}/me/batch123/ok.txt`), true);

console.log(`read pairs: ${pairs} (allowed ${allowed}, denied ${pairs - allowed}), upload pairs: ${uploads}, plus 11 fixed cases`);
console.log(diffs.slice(0, 20).join("\n"));
console.log(diffs.length ? `${diffs.length} MISMATCHES` : "ALL MATCH");
process.exit(diffs.length ? 1 : 0);
