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

// DEV-000263: Sarvi's replies render as a chat app shows them (same rules as the mobile app), and the live timer text.
test("Sarvi chat: markdown replies, copy text and elapsed time", async () => {
  const { parseMarkdown, parseInline, markdownPlain, elapsedText, SarviMarkdown } = await load("/src/pages/master/SarviMarkdown.tsx");
  const blocks = parseMarkdown("# Plan\nFirst line\nsecond line\n\n- one\n  - two\n1. first\n2) second\n```dart\nfinal x = 1;\n```\n> note\n---\nend");
  assert.deepEqual(
    blocks.map((b) => `${b.kind}${b.indent ? `/${b.indent}` : ""}${b.number ? `#${b.number}` : ""}:${b.text}`),
    ["h1:Plan", "p:First line\nsecond line", "ul:one", "ul/1:two", "ol#1:first", "ol#2:second", "code:final x = 1;", "quote:note", "hr:", "p:end"],
  );
  assert.equal(parseMarkdown("```\n\x1B[1mlog")[0].text, "log");
  assert.deepEqual(parseInline("**Done** and *now* `npm test`"), [{ text: "Done", bold: true }, { text: " and " }, { text: "now", italic: true }, { text: " " }, { text: "npm test", code: true }]);
  assert.equal(parseInline("ceo_view.dart and 2 * 3 * 4").length, 1);
  assert.equal(parseInline("open https://core.multisarv.com/ceo.")[1].link, "https://core.multisarv.com/ceo");
  assert.ok(parseInline("[x](javascript:alert(1))").every((s) => !s.link));
  assert.equal(markdownPlain("## Done\n- **one**\n- two\n\nSee [it](https://a.b/c)"), "Done\n\n• one\n• two\n\nSee it (https://a.b/c)");
  assert.equal(elapsedText(12_000), "12s");
  assert.equal(elapsedText(179_000), "2 min");
  assert.equal(elapsedText(65 * 60_000), "1 h 5 min");
  assert.equal(elapsedText(-5), "0s");
  const html = renderToStaticMarkup(createElement(SarviMarkdown, { text: "## काय केलं\n- **Saved** <b>x</b>\n[site](https://a.b)" }));
  assert.match(html, /role="heading"[^>]*>.*काय केलं/);
  assert.match(html, /<strong class="font-semibold">Saved<\/strong>/);
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/);
  assert.match(html, /<a href="https:\/\/a\.b" target="_blank" rel="noreferrer noopener"/);
});

// DEV-000265: Sarvi opens on the last chat (else the newest of this user's), and same-app links in messages are tappable.
test("Sarvi: the chat to open, and in-app links in messages", async () => {
  const { pickSarviResume } = await load("/src/lib/sarviResume.ts");
  const at = (ms) => new Date(ms);
  const talks = [
    { chatId: "talk-old", updatedAt: 1_000, startedTaskId: null },
    { chatId: "talk-ticket", updatedAt: 5_000, startedTaskId: "taskFromTalk" },
  ];
  const tasks = [
    { id: "mine", createdBy: "u1", updatedAt: at(3_000), createdAt: at(100) },
    { id: "someoneElse", createdBy: "u2", updatedAt: at(9_000), createdAt: at(100) },
  ];
  assert.deepEqual(pickSarviResume({ kind: "talk", id: "saved" }, talks, tasks, "u1"), { kind: "talk", id: "saved" });
  // A talk that raised a ticket opens that ticket's task chat; another user's task never counts.
  assert.deepEqual(pickSarviResume(null, talks, tasks, "u1"), { kind: "task", id: "taskFromTalk" });
  assert.deepEqual(pickSarviResume(null, talks.slice(0, 1), tasks, "u1"), { kind: "task", id: "mine" });
  assert.deepEqual(pickSarviResume(null, talks.slice(0, 1), [], "u1"), { kind: "talk", id: "talk-old" });
  assert.equal(pickSarviResume(null, [], tasks, null), null);

  const { parseInline, SarviMarkdown, ticketPath } = await load("/src/pages/master/SarviMarkdown.tsx");
  assert.deepEqual(parseInline("Sarvi task: /ceo?task=YwJ3cDtyTARpQgsuP2H8."), [{ text: "Sarvi task: " }, { text: "/ceo?task=YwJ3cDtyTARpQgsuP2H8", app: "/ceo?task=YwJ3cDtyTARpQgsuP2H8" }, { text: "." }]);
  assert.deepEqual(parseInline("Raised DEV-000265 and started"), [{ text: "Raised " }, { text: "DEV-000265", app: ticketPath("DEV-000265") }, { text: " and started" }]);
  assert.deepEqual(parseInline("**DEV-000265**")[0], { text: "DEV-000265", bold: true, app: "/dev-tickets/DEV-000265" });
  assert.deepEqual(parseInline("[open it](/ceo?task=abc123)"), [{ text: "open it", app: "/ceo?task=abc123" }]);
  // Not same-app paths: another path, a longer id, part of a word, an address on another site, code.
  for (const text of ["/settings?task=abc", "XDEV-000265", "DEV-000265x", "https://evil.example/ceo?task=abc", "`DEV-000265`", "[x](/admin)"])
    assert.ok(parseInline(text).every((x) => !x.app), text);
  assert.equal(parseInline("https://core.multisarv.com/ceo?task=abc")[0].link, "https://core.multisarv.com/ceo?task=abc");
  const html = renderToStaticMarkup(createElement(SarviMarkdown, { text: "See DEV-000265 or /ceo?task=abc" }));
  assert.match(html, /<a href="\/dev-tickets\/DEV-000265" class="[^"]*">DEV-000265<\/a>/);
  assert.match(html, /<a href="\/ceo\?task=abc" class="[^"]*">\/ceo\?task=abc<\/a>/);
  assert.doesNotMatch(html, /target="_blank"/);
});

test("Set password: same rules as the server, and only Master gets the form", async () => {
  const { passwordProblem } = await load("/src/lib/password.ts");
  assert.equal(passwordProblem("abcd1234"), null);
  assert.equal(passwordProblem("a b c d 1 2"), null);
  assert.equal(passwordProblem("short1"), "core.err.weakPassword");
  assert.equal(passwordProblem("x".repeat(129)), "core.err.weakPassword");
  assert.equal(passwordProblem(" abcd1234"), "core.err.passwordSpaces");
  const users = readFileSync(`${root}src/pages/master/Users.tsx`, "utf8");
  assert.match(users, /canSet=\{me\.role === "master"\}/);
  // The form that calls `adminSetPassword` is drawn only when `canSet`.
  assert.match(users, /\{canSet && \(\s*<form/);
});

// DEV-000267: Quotation / Proforma / Invoice labels and print titles.
test("finance: each document kind shows its own status and title", async () => {
  const { invoiceState, docTitle, KIND } = await load("/src/api/fin.ts");
  assert.equal(invoiceState({ kind: "quotation", status: "issued", overdue: false }).label, "Sent");
  assert.equal(invoiceState({ kind: "quotation", status: "issued", overdue: true }).label, "Expired");
  assert.equal(invoiceState({ kind: "quotation", status: "accepted", overdue: false }).label, "Accepted");
  assert.equal(invoiceState({ kind: "proforma", status: "partial", overdue: false }).label, "Partly paid");
  assert.equal(invoiceState({ kind: "proforma", status: "paid", overdue: false }).label, "Fully paid");
  assert.equal(invoiceState({ status: "paid", overdue: false }).label, "Paid");
  assert.equal(docTitle("invoice", false), "Invoice");
  assert.equal(docTitle("invoice", true), "Tax Invoice");
  assert.equal(docTitle("proforma", false), "Proforma Invoice");
  assert.deepEqual(Object.values(KIND).map((k) => k.series), ["INV", "PI", "QUO"]);
});
