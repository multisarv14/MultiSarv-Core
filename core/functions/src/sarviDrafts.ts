/**
 * DEV-000265 (gap 9): drafts, as Claude drafts a message and the owner presses Send. When the owner asks Sarvi to
 * write a mail, a WhatsApp message or a text for someone, Sarvi writes it in a block:
 *
 *   DRAFT: <email | whatsapp | sms | message> | <to, optional> | <subject, email only>
 *   <the message>
 *   ENDDRAFT
 *
 * The app shows it as a draft card (edit, Copy, Open in Mail / WhatsApp / Messages). Nothing is ever sent from Core:
 * "Open" fills the owner's own app, and the owner sends it there.
 */

export type DraftKind = "email" | "whatsapp" | "sms" | "message";
export interface Draft {
  kind: DraftKind;
  to: string;
  subject: string;
  body: string;
}

const BLOCK = /^[ \t]*[*_`]*DRAFT[*_`]*[ \t]*:[ \t]*(.*?)[ \t]*\n([\s\S]*?)^[ \t]*[*_`]*ENDDRAFT[*_`]*[ \t]*$/gm;
const KINDS: Record<string, DraftKind> = { email: "email", mail: "email", "e-mail": "email", whatsapp: "whatsapp", wa: "whatsapp", sms: "sms", text: "sms", message: "message" };

/** The fence the app draws as a draft card. */
export const DRAFT_FENCE = "sarvi-draft";

function clean(v: string | undefined, max: number): string {
  return (v ?? "").replace(/[*_`]+/g, "").replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

/** The head line "email | a@b.com | Subject" → kind, to, subject. An unknown kind is a plain message. */
export function draftHead(head: string): Omit<Draft, "body"> {
  const [k, to, ...subject] = head.split("|");
  return { kind: KINDS[clean(k, 20).toLowerCase()] ?? "message", to: clean(to, 200), subject: clean(subject.join("|"), 200) };
}

/** Claude's reply with each DRAFT block turned into the fenced JSON the app draws as a card. */
export function applyDrafts(reply: string): string {
  return reply
    .replace(BLOCK, (_all, head: string, body: string) => {
      const text = body.replace(/^\s*```[\w-]*\n([\s\S]*?)\n```\s*$/, "$1").replace(/^\n+|\s+$/g, "").slice(0, 20_000);
      if (!text) return "";
      const d: Draft = { ...draftHead(head), body: text };
      if (d.kind !== "email") d.subject = "";
      // The JSON sits on one line, so nothing in the message can close the fence.
      return `\`\`\`${DRAFT_FENCE}\n${JSON.stringify(d)}\n\`\`\``;
    })
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** While the reply is being written: the marker lines are hidden, the message shows as it is written. */
export const DRAFT_MARKS = /^[ \t]*[*_`]*(DRAFT|ENDDRAFT)[*_`]*[ \t]*(:.*)?$/gm;

export const DRAFTS_PROMPT =
  "DRAFTS: when the owner asks you to write a mail, a WhatsApp message, a text or any message for someone, write it as a draft: a line DRAFT: <email|whatsapp|sms|message> | <to> | <subject>, then the message exactly as it should go, then a line ENDDRAFT. <to> is an email address or phone number the owner gave you or that you read in Core for that person; leave it empty when you don't have one, never guess one. Subject only for email. Write it in the owner's voice (first person, polite, their language for that person). The app shows it as a card the owner can edit and open in their own Mail, WhatsApp or Messages app: nothing is sent by you or by Core, so never say it was sent; say it is ready for them to send. Around it write one short sentence at most. One block per message; several versions = several blocks.";
