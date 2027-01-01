/**
 * DEV-000246: Sarvi page chat — the pure rules of "talk first" (ceoDiscuss.ts).
 * DEV-000263: Sarvi never asks whether to raise a ticket or start; the owner tells it ("ticket raise kar", "do it"),
 * and then it starts at once.
 */
export interface Proposal {
  /** Sarvi project id; null = not known yet (Sarvi asks which one). */
  projectId: string | null;
  /** What Sarvi will be told to do: everything agreed in the chat. */
  task: string;
}

/** `START:` (DEV-000263). `PROPOSAL:` is the older name: still taken out of the reply, and read the same way. */
const LINE = /^[ \t]*(?:START|PROPOSAL):[ \t]*(.+)$/gm;

function proposalOf(json: string): Proposal | null {
  try {
    const x = JSON.parse(json) as { projectId?: unknown; task?: unknown };
    const task = typeof x?.task === "string" ? x.task.trim() : "";
    if (task.length < 3 || task.length > 4000) return null;
    return { task, projectId: typeof x.projectId === "string" && x.projectId.trim() ? x.projectId.trim() : null };
  } catch {
    return null;
  }
}

/** The reply without its `START:` lines, plus the last valid one. */
export function splitProposal(reply: string): { text: string; proposal: Proposal | null; more: Proposal[] } {
  const found = [...reply.matchAll(LINE)].map((m) => proposalOf(m[1].trim())).filter((p): p is Proposal => p !== null);
  // DEV-000265 (gap 2): several separate pieces of work in one message run side by side, each with its own ticket:
  // the last START line is the chat's own task (as before), the ones before it (at most MAX_PARALLEL - 1) start too.
  const uniq = found.filter((p, i) => found.findIndex((q) => q.task === p.task) === i);
  return { text: reply.replace(LINE, "").trim(), proposal: uniq.at(-1) ?? null, more: uniq.slice(0, -1).slice(-(MAX_PARALLEL - 1)) };
}

/** DEV-000265 (gap 2): the most tasks one message may start at once. */
export const MAX_PARALLEL = 4;

const GREETING =
  /^(hi+|hii+|hello+|hey+|namaste|namaskar|नमस्कार|नमस्ते|good (morning|afternoon|evening|night)|how are you|kasa ahes|kashi ahes|kaise ho|thanks?|thank you|dhanyawad|ok(ay)?|theek ahe|thik ahe|👍|🙏)( (sarvi|sir))?$/i;

/** A message that is only a greeting or thanks never becomes work, whatever the model says. */
export const isGreeting = (text: string) => GREETING.test(text.trim().replace(/[\s.!,?।]+$/u, "").replace(/\s+/g, " "));

/** A whole word in any script (`\b` does not work for Devanagari). */
const word = (list: string) => new RegExp(`(?<![\\p{L}\\p{M}])(?:${list})(?![\\p{L}\\p{M}])`, "iu");
/** Words that ask for information, in English, Hindi and Marathi (both scripts). */
const ASKS = word("what|which|when|where|who|why|how|tell me|sang|sanga|saang|batao|bata|kay|kya|konta|kontya|konti|kon|kaun|kaunsa|kadhi|kab|kuthe|kahan|kasa|kashi|kaise|kyu|kyun|kiti|kitne|सांग|सांगा|बताओ|काय|क्या|कोण|कौन|कोणता|कोणती|कोणत्या|कधी|कब|कुठे|कहाँ|कसा|कशी|कैसे|क्यों|किती|कितने");
const OPENS = /^(what|which|when|where|who|why|how|any|is|are|was|were|did|does|has|have)\b/i;
/** Hindi / Marathi (both scripts) words that only ask for work, and "please". */
const TOLD = word("please|pls|plz|fix it|kar|karo|kara|karun|karaycha|karaychi|karayche|karna|karni|banav|banao|badal|badlo|kadh|taak|lav|jod|dakhav|pahije|paije|hava|havi|chahiye|कर|करा|करो|करून|करायचा|करायची|करायचे|करना|बनव|बनाओ|बदल|बदलो|काढ|टाक|लाव|जोड|दाखव|पाहिजे|हवा|हवी|हवे|चाहिए");
/**
 * An English verb used as an instruction: it starts a sentence or clause, or follows "can you", "and" and the like.
 * "update", "run" or "start" elsewhere are things being asked about ("aaj kay update ahe?"), not requests.
 */
const ORDERED = new RegExp(
  "(?:^|[.!?,;:\\n]\\s*|(?<![\\p{L}])(?:and|then|(?:can|could|will|would) (?:you|we|u)|need to|want to|should|let'?s)\\s+)(?:(?:also|just)\\s+)?" +
    "(?:add|fix|change|create|make|remove|delete|update|implement|rename|move|hide|set|send|write|improve|redesign|enable|disable|replace|correct|convert|merge|start|run)(?![\\p{L}])" +
    // "update kay ahe?" / "start kadhi honar?" ask about it.
    "(?!\\s+(?:kay|kya|kadhi|kab|ahe|aahe|hai|काय|क्या|कधी|कब|आहे|है)(?![\\p{L}\\p{M}]))",
  "iu",
);

/**
 * DEV-000252 (DEV-000238): a plain question never becomes a ticket, whatever the model says. A request worded as a
 * question ("can you add …?") is still work.
 */
export function isPlainQuestion(text: string): boolean {
  const s = text.trim().replace(/^(?:(?:hi+|hello|hey|namaste|नमस्कार)[\s,!]+)?(?:sarvi[\s,!:]+)?/iu, "");
  if (!(OPENS.test(s) || /[?？]\s*$/.test(s) || ASKS.test(s))) return false;
  return !TOLD.test(s) && !ORDERED.test(s);
}

/**
 * DEV-000263: words that tell Sarvi to go ahead and do the work, in English, Hindi and Marathi (both scripts). A wish
 * ("pahije", "I want") or "please" alone is not here, nor is a bare yes / ok.
 */
const GO = word(
  "go ahead|go on|do it|do this|do that|do the same|do so|proceed|raise|start|begin|ship it|implement|execute|ticket|tiket|tikit|" +
    "kar|karo|kara|karun|kardo|karde|kr|kro|banav|banva|banvun|banao|badal|badla|badlo|kadh|kadha|kadhun|taak|lav|lava|jod|joda|dakhav|hatav|" +
    "suru|shuru|chalu|chaalu|टिकट|तिकीट|तिकिट|टिकिट|कर|करा|करो|करून|करना|कर दो|कर दे|बनव|बनवा|बनाओ|बना दो|बदल|बदला|बदलो|काढ|काढा|टाक|लाव|लावा|जोड|जोडा|दाखव|हटव|सुरू|सुरु|शुरू|चालू",
);

/**
 * DEV-000263: may this message of the owner start work? Only their own words count — never text in DATA, a file or an
 * earlier message. It must tell Sarvi to do something; a greeting, thanks, a bare yes / ok or a plain question never
 * does. Whether it really says "do it now" is Sarvi's call (its `START:` line); both must agree.
 */
export function isInstruction(text: string): boolean {
  const s = text.trim().replace(/\s+/g, " ");
  if (s.length < 2 || isGreeting(s) || isPlainQuestion(s) || NOT_YET.test(s)) return false;
  // An English order alone ("Fix the login crash") is still talk: the owner discusses first and says when to start.
  return GO.test(s);
}

/** "don't start yet", "nako", "thamb", "abhi mat" — the owner holds the work back. */
const NOT_YET = word(
  "don'?t|do not|dont|not yet|wait|hold|stop|nako|naka|nakos|nahi|thamb|thamba|ruk|ruko|mat|abhi nahi|atta nako|नको|नका|नाही|थांब|थांबा|रुको|मत|अभी नहीं",
);

const QUESTION = /[?？]|(?<![\p{L}\p{M}])(?:ka|kya|का|क्या)[\s.!।]*$/iu;
const TICKET = /(?<![\p{L}\p{M}])(?:ticket|tiket|tikit|टिकट|तिकीट|तिकिट|टिकिट)/iu;
const MAKE = /(?<![\p{L}\p{M}])(?:raise|create|open|make|file|log|start|kadh\p{L}*|karu|kru|banv\p{L}*|bana\p{L}*|करू|करूँ|काढू|बनवू|बनाऊ\p{M}*|बनाएँ|खोलू)(?![\p{L}\p{M}])/iu;
const GO_ASK =
  /(?:shall|should|can|may|could) (?:i|we) (?:go ahead|start|begin|proceed|get started)|(?:want|like) me to (?:go ahead|start|begin|proceed)|(?<![\p{L}\p{M}])(?:start|suru|shuru|chalu|सुरू|सुरु|शुरू|चालू) ?(?:karu|kru|karun|करू|करूँ|करें)(?![\p{L}\p{M}])/iu;
const REPLY_YES_NO = /reply\s+"?yes"?\s+or\s+"?no"?/i;

/** One sentence that asks the owner whether to raise a ticket or start ("Shall I create a ticket?", "ticket raise karu ka?"). */
const asksToStart = (s: string) => REPLY_YES_NO.test(s) || (QUESTION.test(s.trim()) && ((TICKET.test(s) && MAKE.test(s)) || GO_ASK.test(s)));

/**
 * DEV-000263: the owner tells Sarvi when to raise a ticket, so a reply never asks it. Such sentences are taken out (also
 * the old server question "Shall I create a Dev ticket and start? Reply "yes" or "no"." in an older chat).
 */
export function dropStartAsk(reply: string): string {
  return reply
    .split("\n")
    .map((line) => line.replace(/[^.!?？।\n]*(?:[.!?？।]+|$)/gu, (part) => (part.trim() && asksToStart(part) ? "" : part)).replace(/\s+$/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The first line of the work, short, for the one-line confirmation. */
export const titleOfWork = (task: string) => {
  const line = task.trim().split("\n")[0].trim().replace(/[.!।\s]+$/u, "");
  return line.length > 90 ? `${line.slice(0, 87)}...` : line;
};
const ist = (d: Date) => d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" });

/** DEV-000263: the one line Sarvi answers when the owner's message started the work. */
export function startedLine(ticketId: string | null, task: string, waitUntil: Date | null, existing = false): string {
  const cut = titleOfWork(task);
  const title = cut.endsWith("...") ? cut : `${cut}.`;
  if (waitUntil) return `${ticketId ? `${existing ? "Saved on" : "Raised"} ${ticketId}. ` : ""}Sarvi starts after the 5-hour limit resets (${ist(waitUntil)} IST): ${title}`;
  if (existing) return `${ticketId ? `Started on ${ticketId}` : "Started"}: ${title}`;
  return ticketId ? `Raised ${ticketId} and started: ${title}` : `Started: ${title}`;
}
