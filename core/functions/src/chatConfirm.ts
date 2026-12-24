/**
 * DEV-000230: is the owner's reply to a release question a clear yes? Decided here, never by the model. The WHOLE
 * message must be one of these phrases (optionally with the asked ticket's id); anything else does not release.
 */
const YES = new Set([
  "yes", "yes please", "yes do it", "yes go ahead", "go ahead", "confirm", "confirmed", "yes confirm", "approve", "yes approve",
  "yes live", "yes live kar", "yes live कर", "yes make it live", "ok kar", "ho", "ho kar", "ho live kar", "haan", "haan kar",
  "हो", "होय", "हो कर", "हो करा", "हो live कर", "हां", "हाँ",
]);
const NO = new Set(["no", "no thanks", "nahi", "nako", "cancel", "stop", "no cancel", "नाही", "नको", "रद्द", "रद्द कर"]);

const clean = (text: string) =>
  text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[.,!।]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** A question mark, "not yet", a second condition or another ticket id all fail the exact match. */
export const isClearYes = (text: string, ticketId: string) => YES.has(clean(clean(text).replace(ticketId.toLowerCase(), " ")));

/** A bare no. Other replies cancel too, but are then also read as a normal message. */
export const isClearNo = (text: string) => NO.has(clean(text));
