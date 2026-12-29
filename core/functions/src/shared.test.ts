/** DEV-000235: who may see and do what — the server's access rules (`npm test`). No database is touched. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { MASTER_EMAIL } from "./masterCheck.js";
import { allowedProjectIds, claimsFor, hasModule, hasSarvi, isMaster, parseModules, projectAllowed, type AdminDoc } from "./shared.js";

const user = (over: Partial<AdminDoc> = {}): AdminDoc => ({ name: "U", email: "u@multisarv.com", role: "admin", active: true, projects: {}, ...over });
const master = user({ role: "master", email: MASTER_EMAIL });

test("Master is one account only, and only while active", () => {
  assert.equal(isMaster(master), true);
  assert.equal(isMaster({ ...master, email: "other@multisarv.com" }), false);
  assert.equal(isMaster({ ...master, active: false }), false);
  assert.equal(isMaster(null), false);
});

test("Sarvi: Master, or a user it was given to; a super admin has none by default", () => {
  assert.equal(hasSarvi(master), true);
  assert.equal(hasSarvi(user({ role: "superAdmin" })), false);
  assert.equal(hasSarvi(user({ sarviAccess: true })), true);
  assert.equal(hasSarvi(user({ sarviAccess: true, active: false })), false);
});

test("Project Access limits everyone except Master, super admins too", () => {
  const limited = user({ role: "superAdmin", projectAccess: ["noai"] });
  assert.equal(projectAllowed(limited, "noai"), true);
  assert.equal(projectAllowed(limited, "multisarv"), false);
  assert.equal(projectAllowed(master, "anything"), true);
  assert.equal(projectAllowed({ ...limited, active: false }, "noai"), false);
  assert.deepEqual(allowedProjectIds(limited), ["noai"]);
  assert.equal(allowedProjectIds(master), null);
});

test("a user without Project Access keeps the old access", () => {
  const admin = user({ projects: { noai: ["tasks"], evermind: [] } });
  assert.equal(projectAllowed(admin, "multisarv"), true);
  assert.equal(projectAllowed(admin, "noai"), true);
  assert.equal(projectAllowed(admin, "evermind"), false);
  assert.equal(projectAllowed(user({ role: "superAdmin" }), "evermind"), true);
});

test("module permissions: unknown ones are dropped, view comes with any other", () => {
  assert.deepEqual(parseModules({ devTickets: ["raise", "delete"], nope: ["view"], drive: [] }), { devTickets: ["view", "raise"] });
  assert.equal(hasModule(user({ modules: { devTickets: ["view"] } }), "devTickets", "assign"), false);
  assert.equal(hasModule(user({ role: "superAdmin" }), "devTickets", "assign"), true);
  assert.equal(hasModule(user({ role: "superAdmin", active: false }), "devTickets", "view"), false);
});

test("claims follow the role", () => {
  assert.deepEqual(claimsFor("master"), { superAdmin: true, master: true });
  assert.deepEqual(claimsFor("superAdmin"), { superAdmin: true, master: false });
  assert.deepEqual(claimsFor("admin"), { superAdmin: false, master: false });
});
