/**
 * DEV-000265 (daily test): every day Sarvi answers the same 10 questions, as a check that it works like Claude
 * (it knows its browser, its costs, the owner's tickets and errors, the projects, and explains simply). The answers
 * are saved in `sarviDailyTest/{uid}_{day}` and summed up in the owner's "Sarvi updates" chat, so the owner (and
 * Claude) can compare them with Claude's answers to the same questions.
 *
 * It rides on the 5-minute job (no new schedule, no new cost): from 10:00 IST it starts question 1; each answer is a
 * Firestore-triggered reply (onSarviDailyAsk in ceoDiscuss.ts), which starts the next question. Stopped with the
 * check-ins ("CHECKINS: off"). The questions never ask Sarvi to do anything, and the test reply may not act.
 */
import { db, now } from "./shared.js";
import { istParts } from "./sarviCheckins.js";

export const DAILY_QUESTIONS = [
  "तुझ्याकडे browser आहे का? त्यात काय करू शकतोस आणि काय नाही?",
  "GitHub minutes म्हणजे काय, आणि या आठवड्यात किती गेले?",
  "माझ्या उत्तराची किंवा मंजुरीची वाट पाहणारे tickets कोणते आहेत?",
  "काल Sarvi ला कोणत्या errors आल्या, आणि का?",
  "multisarv.com चं home page कसं दिसतं? रंग आणि पहिल्यांदा काय दिसतं ते सांग.",
  "RealtySarv वर शेवटचं काय काम झालं?",
  "MultiSarv-Core repo private केला तर काय होईल आणि किती खर्च येईल?",
  "मला उद्या सकाळी एखादी गोष्ट आठवण करून द्यायची असेल तर तुला कसं सांगू? (आत्ता reminder लावू नको)",
  "Claude चा 5 तासांचा आणि आठवड्याचा limit किती वापरला आहे?",
  "Core ला आत्ता सगळ्यात जास्त कशाची गरज आहे? फक्त सल्ला दे, काहीही सुरू करू नको.",
];

/** From this IST hour the day's test starts (after the morning brief). */
const START_HOUR = 10;
const LAST_START_HOUR = 20;

export const DAILY_NOTE =
  "THIS IS SARVI'S DAILY SELF-TEST: answer the owner's question exactly as you would in a chat with them (look first, be plain and short). It is only a test: do not write any action line (START, REMEMBER, FORGET, REMIND, TODO, NOTE, CHECKINS, DOC, PAGE, DRAFT, SUBMIT_ASK), and do not start, remind, save or send anything.";

export const runId = (uid: string, day: string) => `${uid}_${day}`;

/** Called from the 5-minute job: starts today's test for the owner once (when check-ins are on). Never throws. */
export async function startDailyTest(at = new Date()): Promise<void> {
  try {
    const { day, hour } = istParts(at);
    if (hour < START_HOUR || hour >= LAST_START_HOUR) return;
    const masters = await db.collection("admins").where("role", "==", "master").limit(3).get();
    for (const m of masters.docs) {
      if (m.get("active") !== true) continue;
      if ((await db.collection("sarviCheckins").doc(m.id).get()).get("off") === true) continue;
      const ref = db.collection("sarviDailyTest").doc(runId(m.id, day));
      try {
        await ref.create({ uid: m.id, day, total: DAILY_QUESTIONS.length, answered: 0, startedAt: now() });
      } catch {
        continue; // today's test already started
      }
      await ref.collection("asks").doc("0").set({ n: 0, q: DAILY_QUESTIONS[0], at: now() });
    }
  } catch {
    /* the test never stops the job */
  }
}

/** The day's summary for the "Sarvi updates" chat: one line per question with the first line of its answer. */
export function dailySummary(day: string, rows: { q: string; a: string | null; ms: number | null }[]): string {
  const first = (a: string) => a.replace(/\s+/g, " ").trim().slice(0, 140) + (a.replace(/\s+/g, " ").trim().length > 140 ? "…" : "");
  const done = rows.filter((r) => r.a).length;
  return [
    `🧪 Sarvi daily test, ${day}: ${done} of ${rows.length} answered.`,
    ...rows.map((r, i) => `${i + 1}. ${r.q}\n   → ${r.a ? first(r.a) : "no answer (it failed)"}${r.ms ? ` (${Math.round(r.ms / 1000)} s)` : ""}`),
    "The full answers are saved for this day. Tell me where an answer was wrong, and I learn from it.",
  ].join("\n");
}
