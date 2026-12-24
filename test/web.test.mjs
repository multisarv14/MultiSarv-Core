// DEV-000235: web access checks and ticket tabs (`npm test`). Vite loads the app's TypeScript, so no extra test package.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
// `runnerImport` never reads vite.config.ts (it forces `configFile: false`), so the `@` alias is passed here.
const resolve = { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } };
const load = async (path) => (await runnerImport(path, { root, resolve, logLevel: "error" })).module;

test("web project and Sarvi access", async () => {
  const { canProject, hasSarvi, canModule, projectMenus } = await load("/src/context/session.tsx");
  const user = (over) => ({ role: "admin", active: true, projects: {}, modules: {}, ...over });
  const limited = user({ role: "superAdmin", projectAccess: ["noai"] });
  assert.equal(canProject(limited, "noai"), true);
  assert.equal(canProject(limited, "multisarv"), false);
  assert.equal(canProject(user({ role: "master" }), "anything"), true);
  assert.equal(canProject(user({ active: false }), "multisarv"), false);
  assert.equal(projectMenus(limited, "evermind"), null);
  assert.equal(hasSarvi(user({ role: "superAdmin" })), false);
  assert.equal(hasSarvi(user({ sarviAccess: true })), true);
  assert.equal(canModule(user({ modules: { devTickets: ["view"] } }), "devTickets", "assign"), false);
});

test("every ticket tab is under exactly one button", async () => {
  const { TICKET_TABS, TICKET_PICKS, PICK_TABS, tabOfTicket, firstPick } = await load("/src/api/tickets.ts");
  assert.deepEqual(TICKET_PICKS.flatMap((p) => PICK_TABS[p]).sort(), [...TICKET_TABS].sort());
  assert.equal(tabOfTicket({ status: "closed", cancelled: true }), "discarded");
  assert.equal(tabOfTicket({ status: "closed" }), "closed");
  assert.equal(firstPick((p) => (p === "hold" ? 1 : 0)), "hold");
});
