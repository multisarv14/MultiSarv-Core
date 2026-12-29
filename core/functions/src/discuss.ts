/**
 * DEV-000246: Sarvi page new chat — the pure rules of "discuss first, start only after a yes" (ceoDiscuss.ts).
 */
export interface Proposal {
  /** Sarvi project id; null = not known yet (Sarvi asks which one). */
  projectId: string | null;
  /** What Sarvi will be told to do — shown to the user before the yes. */
  task: string;
}

const LINE = /^[ \t]*PROPOSAL:[ \t]*(.+)$/gm;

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

/** The reply without its `PROPOSAL:` lines, plus the last valid proposal. */
export function splitProposal(reply: string): { text: string; proposal: Proposal | null } {
  const found = [...reply.matchAll(LINE)].map((m) => proposalOf(m[1].trim())).filter((p): p is Proposal => p !== null);
  return { text: reply.replace(LINE, "").trim(), proposal: found.at(-1) ?? null };
}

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
