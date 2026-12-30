// DEV-000235: web access checks and ticket tabs (`npm test`). Vite loads the app's TypeScript, so no extra test package.
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { parseSync, runnerImport } from "vite";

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
  // DEV-000252: "Waiting for you" is its own button; an unassigned ticket is Open, not Working.
  assert.equal(tabOfTicket({ status: "hold", holdReason: "waitingYou" }), "waitingYou");
  assert.equal(tabOfTicket({ status: "hold", holdReason: "fixError" }), "hold");
  assert.equal(tabOfTicket({ status: "inProcess", assignedTo: null }), "open");
  assert.equal(tabOfTicket({ status: "inProcess", assignedTo: { uid: "u1", name: "A" } }), "inProcess");
});

// DEV-000257: "runner" and "tidy" are not task ids, so they must not link to a chat.
test("What Sarvi learned: the source label of a lesson", async () => {
  const { Source } = await load("/src/pages/master/CeoLearned.tsx");
  const show = (source) => renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Source, { l: { source } })));
  assert.equal(show("runner"), "<span>Added by the runner</span>");
  assert.equal(show("tidy"), "<span>Merged by tidy</span>");
  assert.equal(show("manual"), "<span>Added by you</span>");
  assert.equal(show(null), "<span>Source unknown</span>");
  assert.match(show("YwJ3cDtyTARpQgsuP2H8"), /^<a [^>]*href="\/ceo\?task=YwJ3cDtyTARpQgsuP2H8"[^>]*>Learned from a chat<\/a>$/);
});

// PR #11: React calls whatever an effect returns as its cleanup. Newer Chrome returns a Promise from the scroll
// methods, so an effect that returns one crashes the page ("… is not a function"). No DOM here: the source is checked.
const SCROLL = ["scroll", "scrollBy", "scrollTo", "scrollIntoView"];
const isFunction = (n) => /Function/.test(n.type);
const children = (n) => Object.values(n).flat().filter((c) => typeof c?.type === "string");
const hasScroll = (n) =>
  !isFunction(n) && n.operator !== "void" &&
  ((n.type === "CallExpression" && SCROLL.includes(n.callee.property?.name)) || children(n).some(hasScroll));
// What an effect's own `return`s give back; nested functions (the cleanup, handlers) are not the effect's return.
const returned = (n) =>
  isFunction(n) ? [] : n.type === "ReturnStatement" ? [n.argument].filter(Boolean) : children(n).flatMap(returned);

function scrollReturningEffects(file, code) {
  const { program, errors } = parseSync(file, code);
  assert.deepEqual(errors, [], file);
  const found = [];
  const visit = (n) => {
    const effect = n.type === "CallExpression" && /^use(Layout|Insertion)?Effect$/.test(n.callee.name) && n.arguments[0];
    if (effect && isFunction(effect)) {
      const body = effect.body;
      if ((body.type === "BlockStatement" ? returned(body) : [body]).some(hasScroll))
        found.push(`${file}:${code.slice(0, n.start).split("\n").length}`);
    }
    children(n).forEach(visit);
  };
  visit(program);
  return found;
}

test("no effect returns the result of a scroll call", () => {
  const check = (effect) => scrollReturningEffects("sample.tsx", `useEffect(${effect}, []);`).length;
  // The line that crashed a new Sarvi chat, then the fixed one.
  assert.equal(check(`() => end.current?.scrollIntoView({ block: "end" })`), 1);
  assert.equal(check(`() => { end.current?.scrollIntoView({ block: "end" }); }`), 0);
  assert.equal(check(`() => { return el.scrollTo(0, 0); }`), 1);
  assert.equal(check(`() => { return () => el.scrollTo(0, 0); }`), 0);

  const files = globSync("src/**/*.{ts,tsx}", { cwd: root });
  assert.ok(files.includes("src/pages/master/Ceo.tsx"));
  assert.deepEqual(files.flatMap((f) => scrollReturningEffects(f, readFileSync(`${root}/${f}`, "utf8"))), []);
});
