import assert from "node:assert/strict";
import { test } from "node:test";

import { answerIn } from "./chatActions.js";
import { isGreeting, isPlainQuestion, splitProposal } from "./discuss.js";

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
    "Fix the login crash",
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

test("a PROPOSAL line is taken out of the reply", () => {
  const r = splitProposal('Understood.\nPROPOSAL: {"projectId":"multisarv","task":"Add a search box"}');
  assert.equal(r.text, "Understood.");
  assert.deepEqual(r.proposal, { projectId: "multisarv", task: "Add a search box" });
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
