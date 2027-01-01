/**
 * DEV-000265 (gap 1): the owner's yes before Sarvi's browser sends a form. Sarvi fills the form, then ends its reply
 * with `SUBMIT_ASK: <site> | <what it sends>`; the app keeps that ask for 30 minutes (one per owner). When the
 * owner's next message in the same chat is a plain yes, that reply's browser may press the send button on that
 * site, once. Anything else (a no, another chat, a later time) and the form is never sent.
 */
import { db, now } from "./shared.js";

const ASK_TTL_MS = 30 * 60_000;
const ref = (uid: string) => db.collection("sarviBrowser").doc(uid);

/** Claude's reply → its SUBMIT_ASK line (site + what) and the reply without it. */
export function splitSubmitAsk(reply: string): { text: string; ask: { host: string; what: string } | null } {
  let ask: { host: string; what: string } | null = null;
  const text = reply
    .split("\n")
    .filter((line) => {
      const m = /^\s*[*_`]*SUBMIT_ASK[*_`]*\s*:\s*(.*)$/.exec(line);
      if (!m) return true;
      const [host, ...what] = m[1].split("|");
      const h = host.replace(/[*_`\s]/g, "").toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
      if (/^[a-z0-9.-]+\.[a-z]{2,24}$/.test(h)) ask = { host: h, what: what.join("|").replace(/\s+/g, " ").trim().slice(0, 200) };
      return false;
    })
    .join("\n")
    .trim();
  return { text, ask };
}

/** A plain yes from the owner ("हो", "ho", "yes kar", "submit kar", "पाठव"). Anything longer or unsure is not one. */
export function isPlainYes(message: string): boolean {
  const m = message.trim().toLowerCase();
  if (!m || m.length > 40 || /\?|\b(no|nako|nahi|don'?t|wait|thamb|ka)\b|नको|नाही|थांब|का(\s|$)/.test(m)) return false;
  return /^(हो|होय|हां|हा|हाँ|ho|hoy|hoo|yes|y|ok|okay|haan|han|kar|कर|submit|send|pathav|पाठव|सबमिट)(\s|[.!,]|$)/.test(m);
}

/** Keeps the ask for this chat; returns the reply without the line, plus one line saying what a yes does. */
export async function applySubmitAsk(uid: string, chat: string, reply: string): Promise<string> {
  const { text, ask } = splitSubmitAsk(reply);
  if (!ask) return reply;
  await ref(uid).set({ submit: { ...ask, chat, at: now() } }, { merge: true });
  return `${text}\n\n🔒 Nothing is sent yet. Say "हो" to send it on ${ask.host}${ask.what ? ` (${ask.what})` : ""}.`;
}

/** The site where this message (a plain yes, in the chat that asked, within 30 min) lets the form be sent; used up. */
export async function submitHostFor(uid: string, chat: string, latest: string): Promise<string | null> {
  const d = await ref(uid).get();
  const s = d.get("submit") as { host?: string; chat?: string; at?: { toMillis?: () => number } } | undefined;
  if (!s?.host || s.chat !== chat) return null;
  const fresh = Date.now() - (s.at?.toMillis?.() ?? 0) < ASK_TTL_MS;
  // One answer per ask: yes or not, the ask is gone after the next message in that chat.
  await ref(uid).set({ submit: null }, { merge: true });
  return fresh && isPlainYes(latest) ? s.host : null;
}

export const BROWSER_TOOLS_NOTE =
  "BROWSER TOOLS: on the sites named below you also have your own browser tools (open, look, click, type, select, scroll, back, screenshot), as Claude does: use them when the owner asks you to do something on the page (open a menu, search the site, fill a form, go to another page), then say what you did and what the page showed. You never log in, sign up, pay, order, delete, or type passwords, card numbers, OTPs or bank details; those tools refuse them, and you tell the owner which step is theirs. To send a form: fill it, tell the owner exactly what you filled in, and end your reply with one line SUBMIT_ASK: <site> | <what it sends>. Only when they say yes does the next reply's browser let you press the send button, once. Never say something was sent or saved unless the page showed it.";
