import assert from "node:assert/strict";
import { test } from "node:test";

import { answerIn } from "./chatActions.js";
import { dropStartAsk, isGreeting, isInstruction, isPlainQuestion, splitProposal, startedLine } from "./discuss.js";

test("DEV-000252: a plain question never becomes a ticket; a request still does", () => {
  for (const q of [
    "Hi sarvi mala na last apk Kontya ticket madhe build zala ahe te sang",
    "Which ticket was the last APK built in?",
    "When was the last release?",
    "आज किती तिकीट बंद झाली?",
    "Login kyu nahi ho raha?",
    "aaj kay update ahe?",
    "Aaj kay update ahe",
    "update kay ahe?",
    "आज काय update आहे?",
    "Any update on the APK?",
    "Did the last run fail?",
    "Build kadhi start honar?",
    "What was the last change?",
  ])
    assert.equal(isPlainQuestion(q), true, q);
  for (const w of [
    "Can you add a Clear button to the filter?",
    "Home page var count card add kar",
    "Why is this still red, please fix it",
    "Ticket list madhe status column badal",
    "Update the home page title",
    "Could you also start the APK build?",
    "Login fail ka hotoy? Fix the error",
    "Kiti tickets te dakhavnara card add karaycha ahe",
    "स्टेटस कॉलम बदल, कधी होईल?",
  ])
    assert.equal(isPlainQuestion(w), false, w);
});

test("a START line (or the older PROPOSAL line) is taken out of the reply", () => {
  const r = splitProposal('Understood.\nSTART: {"projectId":"multisarv","task":"Add a search box"}');
  assert.equal(r.text, "Understood.");
  assert.deepEqual(r.proposal, { projectId: "multisarv", task: "Add a search box" });
  const old = splitProposal('Understood.\nPROPOSAL: {"projectId":"multisarv","task":"Add a search box"}');
  assert.deepEqual(old, r);
});

test("no project yet, broken JSON and an empty task", () => {
  assert.equal(splitProposal('PROPOSAL: {"projectId":null,"task":"Add a search box"}').proposal?.projectId, null);
  assert.equal(splitProposal("PROPOSAL: {oops").proposal, null);
  assert.equal(splitProposal('PROPOSAL: {"projectId":"a","task":""}').proposal, null);
  assert.equal(splitProposal("A normal answer.").proposal, null);
});

test("greetings and thanks are never work", () => {
  for (const t of ["hi", "Hello!", "namaskar", "good morning Sarvi", "how are you?", "thanks", "ok", "theek ahe"]) assert.equal(isGreeting(t), true, t);
  for (const t of ["hi, add a search box", "ok also change the title", "add a greeting on the login page"]) assert.equal(isGreeting(t), false, t);
});

test("only a clear yes starts work", () => {
  for (const t of ["yes", "Yes.", "ho", "हो", "haan"]) assert.equal(answerIn(t), "yes", t);
  for (const t of ["ok", "ok ahe kar sagal", "theek ahe", "yes but change the colour", "what will it change?"]) assert.equal(answerIn(t), null, t);
});

test("DEV-000263: only the owner's own words telling Sarvi to do it may start work", () => {
  for (const w of [
    "ticket raise kar",
    "Ticket kadh",
    "he kar",
    "Start kar",
    "करून टाक",
    "टिकट बनवा",
    "go ahead",
    "Do it.",
    "yes do it",
    "ho kar",
    "हो, कर",
    "Home page var count card add kar",
    "ok, sagla kar",
  ])
    assert.equal(isInstruction(w), true, w);
  for (const q of [
    "yes",
    "Yes.",
    "ho",
    "हो",
    "ok",
    "theek ahe",
    "thanks",
    "yes please",
    "please",
    "hi sarvi",
    "what is open today?",
    "how is DEV-000901 going?",
    "Ticket chi status kay ahe?",
    "I am thinking about a search box",
    "search box pahije",
    "Fix the login crash",
    "start karu nako",
    "don't start yet",
    "atta nako, nantar kar",
    "थांब, अजून नको",
  ])
    assert.equal(isInstruction(q), false, q);
});

test("DEV-000263: a reply never asks whether to raise a ticket or start", () => {
  const cases: [string, string][] = [
    ["Sure.\nShall I raise a ticket for this?", "Sure."],
    ['Project: MultiSarv Core\nWork: Add a box\n\nShall I create a Dev ticket and start? Reply "yes" or "no".', "Project: MultiSarv Core\nWork: Add a box"],
    ["Okay. Ticket raise karu ka?", "Okay."],
    ["ठीक आहे. मी तिकीट काढू का?", "ठीक आहे."],
    ["Done. Shall I start?", "Done."],
    ["Do you want me to go ahead with this?", ""],
  ];
  for (const [reply, left] of cases) assert.equal(dropStartAsk(reply), left, reply);
  // Real questions about the work, and other text, stay exactly as written.
  for (const keep of ["Should the button be blue or green?", "Should I make the button blue?", "Which ticket do you mean? It is v2.0 now.", "Raised DEV-000270 and started: Add a box.", "Line one.\nLine two!"])
    assert.equal(dropStartAsk(keep), keep, keep);
});

test("DEV-000263: the one line Sarvi answers when work starts", () => {
  assert.equal(startedLine("DEV-000270", "Add a search box on the projects page\nwith a clear button", null), "Raised DEV-000270 and started: Add a search box on the projects page.");
  assert.equal(startedLine(null, "Add a box.", null), "Started: Add a box.");
  assert.equal(startedLine("DEV-000270", "Make the box wider", null, true), "Started on DEV-000270: Make the box wider.");
  const at = new Date("2026-12-30T16:40:00Z");
  assert.match(startedLine("DEV-000270", "Add a box", at), /^Raised DEV-000270\. Sarvi starts after the 5-hour limit resets \(30 Dec, 10:10 pm IST\): Add a box\.$/);
  assert.equal(startedLine("DEV-1", "x".repeat(200), null).length < 130, true);
  assert.equal(startedLine("DEV-1", "x".repeat(200), null).includes("...."), false);
});

test("DEV-000265: parallel work: several START lines, the last is the chat's own, the rest start too (at most 4)", () => {
  const lines = ["a", "b", "c", "d", "e"].map((x) => `START: {"projectId":"p","task":"Work ${x}"}`).join("\n");
  const r = splitProposal(`Starting.\n${lines}\nSTART: {"projectId":"p","task":"Work e"}`);
  assert.equal(r.text, "Starting.");
  assert.equal(r.proposal?.task, "Work e");
  assert.deepEqual(r.more.map((p) => p.task), ["Work b", "Work c", "Work d"]);
  assert.deepEqual(splitProposal('START: {"projectId":"p","task":"Only"}').more, []);
});
