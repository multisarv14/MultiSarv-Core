// DEV-000235: shared setup of the rules tests — the real rules files on the local emulators, with made-up people.
import { readFileSync } from "node:fs";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc } from "firebase/firestore";

const rules = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

const person = (over) => ({ name: "U", email: "u@multisarv.com", role: "admin", active: true, projects: {}, modules: {}, ...over });

export const PEOPLE = {
  master: person({ role: "master", email: "r@multisarv.com" }),
  /** Says Master, but is not the one Master account. */
  fake: person({ role: "master", email: "x@multisarv.com" }),
  boss: person({ role: "superAdmin", projectAccess: ["noai"] }),
  /** Dev tickets: view only, so only tickets raised by or assigned to them. */
  dev: person({ projectAccess: ["noai"], modules: { devTickets: ["view"] } }),
  lead: person({ projectAccess: ["noai"], modules: { devTickets: ["view", "assign"], clientTickets: ["view"] } }),
  sarvi: person({ projectAccess: ["noai"], sarviAccess: true }),
  /** Same modules as `lead`, another project. */
  other: person({ projectAccess: ["evermind"], modules: { devTickets: ["view", "assign"], clientTickets: ["view"] } }),
  gone: person({ active: false, projectAccess: ["noai"], sarviAccess: true, modules: { devTickets: ["view", "assign"] } }),
};

const CLAIMS = { master: { superAdmin: true, master: true }, fake: { superAdmin: true, master: true }, boss: { superAdmin: true } };

export async function setup() {
  return initializeTestEnvironment({
    projectId: "demo-multisarv",
    firestore: { rules: rules("firestore.rules") },
    storage: { rules: rules("storage.rules") },
  });
}

/** Writes docs past the rules: `{ "path/id": data }`, plus every admin in PEOPLE. */
export async function seed(env, docs) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const all = { ...Object.fromEntries(Object.entries(PEOPLE).map(([id, p]) => [`admins/${id}`, p])), ...docs };
    await Promise.all(Object.entries(all).map(([path, data]) => setDoc(doc(db, path), data)));
  });
}

/** A signed-in person, or signed out when `uid` is null. */
export const as = (env, uid) => (uid ? env.authenticatedContext(uid, CLAIMS[uid] ?? {}) : env.unauthenticatedContext());
