import assert from "node:assert/strict";
import { test } from "node:test";

import { checkReminder, nextAfter, remindAsk, remindersPrompt, splitReminders, whenText } from "./discussSchedule.js";

test("DEV-000265: a message that asks for a reminder, in English, Marathi and Hindi", () => {
  for (const s of [
    "Remind me tomorrow at 9 to call Mukesh",
    "set a reminder for Friday 5 pm",
    "Schedule a check every morning at 9",
    "उद्या सकाळी 10 ला आठवण करून दे",
    "मला रोज सकाळी 9 ला tickets ची आठवण दे",
    "udya 10 la athvan karun de",
    "शेड्यूल लाव: दर सोमवारी report",
    "kal 5 baje yaad dilana",
    "कल याद दिलाना",
    "Cancel the reminder about Mukesh",
  ])
    assert.equal(remindAsk(s), true, s);
  for (const s of ["How many users are there?", "हे लक्षात ठेव: आधी चर्चा", "ticket raise kar", "What does the scheduler code do?"]) assert.equal(remindAsk(s), false, s);
});

test("DEV-000265: REMIND / UNREMIND lines are taken out of the reply", () => {
  const r = splitReminders('Ok.\nREMIND: {"at":"2027-01-01T09:00:00+05:30","repeat":"daily","text":"Check tickets"}\n**UNREMIND:** abc123\nREMIND: not json');
  assert.equal(r.text, "Ok.");
  assert.deepEqual(r.add, [{ at: "2027-01-01T09:00:00+05:30", repeat: "daily", text: "Check tickets" }]);
  assert.deepEqual(r.cancel, ["abc123"]);
});

test("DEV-000265: a reminder's time is checked; a time with no zone is IST", () => {
  const at = new Date("2026-12-31T06:00:00Z"); // 11:30 am IST
  const ok = checkReminder({ at: "2026-12-31T18:00:00", repeat: "none", text: "Call Mukesh" }, at);
  assert.ok(ok.ok && ok.nextAt.toISOString() === "2026-12-31T12:30:00.000Z");
  assert.equal(checkReminder({ at: "2026-12-31T09:00:00+05:30", repeat: "none", text: "x" }, at).ok, false);
  const daily = checkReminder({ at: "2026-12-31T09:00:00+05:30", repeat: "daily", text: "Tickets" }, at);
  assert.ok(daily.ok && daily.nextAt.toISOString() === "2027-01-01T03:30:00.000Z");
  assert.equal(checkReminder({ at: "soon", repeat: "none", text: "x" }, at).ok, false);
  assert.equal(checkReminder({ at: "2027-01-01T09:00:00+05:30", repeat: "none", text: " " }, at).ok, false);
  assert.equal(checkReminder({ at: "2029-01-01T09:00:00+05:30", repeat: "none", text: "x" }, at).ok, false);
  const weird = checkReminder({ at: "2027-01-01T09:00:00+05:30", repeat: "hourly", text: "x" }, at);
  assert.ok(weird.ok && weird.repeat === "none");
});

test("DEV-000265: the next time of a repeating reminder", () => {
  const due = new Date("2027-01-01T03:30:00Z"); // Fri 1 Jan, 9:00 am IST
  assert.equal(nextAfter(due, "none", due), null);
  assert.equal(nextAfter(due, "daily", due)?.toISOString(), "2027-01-02T03:30:00.000Z");
  assert.equal(nextAfter(due, "weekdays", due)?.toISOString(), "2027-01-04T03:30:00.000Z"); // Monday
  assert.equal(nextAfter(due, "weekly", due)?.toISOString(), "2027-01-08T03:30:00.000Z");
  assert.equal(nextAfter(new Date("2027-01-31T03:30:00Z"), "monthly", new Date("2027-01-31T03:30:00Z"))?.toISOString(), "2027-02-28T03:30:00.000Z");
  // Missed ticks (the job was down): the next time after now, not a pile of old ones.
  assert.equal(nextAfter(due, "daily", new Date("2027-01-05T00:00:00Z"))?.toISOString(), "2027-01-05T03:30:00.000Z");
});

test("DEV-000265: the prompt gives the time now and the saved reminders with ids", () => {
  const p = remindersPrompt([{ id: "r1", text: "Check tickets", nextAt: new Date("2027-01-01T03:30:00Z"), repeat: "daily" }], new Date("2026-12-31T06:00:00Z"));
  assert.match(p, /time now is .*11:30 am IST/i);
  assert.match(p, /\[r1\] .*9:00 am, every day: Check tickets/);
  assert.match(whenText(new Date("2027-01-01T03:30:00Z")), /Fri.*1 Jan.*9:00 am/);
});
