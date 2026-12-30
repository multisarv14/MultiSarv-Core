import assert from "node:assert/strict";
import { test } from "node:test";

import { ruleAsk, rulesPrompt } from "./discussRules.js";

test("DEV-000261: a message that asks Sarvi to remember a rule, in English, Marathi and Hindi", () => {
  for (const s of [
    "Remember: always run the tests before you say it is done",
    "please remember this, reply in Marathi",
    "Keep in mind that the APK goes last",
    "From now on, write short status lines",
    "Don't forget to close the ticket once it is live",
    "Never forget: deploy the backend before the web",
    "हे लक्षात ठेव: आधी चर्चा करायची",
    "हे लक्षात ठेवा, ticket माझ्या सांगण्यावरच",
    "he lakshat thev, aadhi discuss kar",
    "laxat theva ki APK shevti",
    "यापुढे प्रत्येक बदलावर कोणी आणि कधी लिही",
    "हे विसरू नकोस, tests चालव",
    "visaru nakos, tests chalav",
    "yaad rakhna, pehle tests chalana",
    "याद रखो कि APK last में बनता है",
    "ये मत भूलना कि tests चलाने हैं",
  ])
    assert.deepEqual(ruleAsk(s), { remember: true, forget: false }, s);
});

test("DEV-000261: a message that asks Sarvi to forget a rule", () => {
  for (const s of ["Forget the rule about short replies", "Delete that rule", "हे विसर", "तो नियम काढ", "visar te", "भूल जाओ वो वाला नियम", "bhool ja"])
    assert.equal(ruleAsk(s).forget, true, s);
  // Both in one message.
  assert.deepEqual(ruleAsk("Forget the old one and remember the new one: replies in English"), { remember: true, forget: true });
});

test("DEV-000261: ordinary work and questions are no rule", () => {
  for (const s of ["Add a search box on the projects page", "आज किती तिकीट बंद झाली?", "Fix the login crash", "Home page var count card add kar", "what did you do today?", "hi"])
    assert.deepEqual(ruleAsk(s), { remember: false, forget: false }, s);
});

test("DEV-000261: only Master is told how to save rules; the rule ids are listed for forget", () => {
  const master = { name: "Ram", email: "r@multisarv.com", role: "master", active: true } as never;
  const other = { name: "Dev", email: "dev@example.com", role: "superAdmin", active: true, sarviAccess: true } as never;
  const rules = [{ id: "r1", text: "Reply in Marathi" }];
  assert.match(rulesPrompt(master, rules), /REMEMBER: <the rule/);
  assert.match(rulesPrompt(master, rules), /- \[r1\] Reply in Marathi/);
  assert.match(rulesPrompt(master, []), /No saved rules yet/);
  assert.doesNotMatch(rulesPrompt(other, []), /REMEMBER:/);
  assert.match(rulesPrompt(other, []), /only the owner/);
});
