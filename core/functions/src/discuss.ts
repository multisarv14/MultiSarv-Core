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
