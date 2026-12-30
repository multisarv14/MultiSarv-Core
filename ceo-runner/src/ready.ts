/**
 * DEV-000262: Sarvi says itself whether its work is ready for the CEO's review, with the checks it ran as proof.
 *
 * The agent ends its final reply with a `Checks run:` list (`- <command> → pass|fail`) and a last line
 * `READY: yes` or `READY: no — <reason>`. The runner sends the ticket to Review only when Sarvi did not say "no" (and
 * listed no failed check). Without a READY line nothing changes (today's behaviour). Pure functions: unit-tested.
 */

export interface CheckRun {
  command: string;
  /** null = the line did not say pass or fail. */
  ok: boolean | null;
}

export interface Readiness {
  /** null = Sarvi wrote no READY line. */
  ready: boolean | null;
  /** Sarvi's reason after `READY: no`, or the failed check, in plain words. "" when ready. */
  reason: string;
  checks: CheckRun[];
}

/** Prompt rule for every agent run. */
export const READY_RULE = [
  "- Test your own work: run the project's tests / checks that fit the change (for example `npm test`, `npm run build`, `npx tsc --noEmit`, `node --test`, `flutter test`).",
  "- At the end of your final reply add a `Checks run:` list, one line per test / check command you ran: `- <command> → pass` or `- <command> → fail`. Write `- none` if you ran none.",
  "- The very last line of your final reply is `READY: yes` when the work is finished and every check you ran passed, or `READY: no — <one short plain reason>` when something failed, is unfinished, or you are blocked. Never write READY: yes after a failed check. (If you stop with CEO_YES_NEEDED, put that line after the READY line.)",
].join("\n");

/** One line without markdown emphasis / code marks, so `**READY:** no` reads like `READY: no`. */
const plain = (line: string) => line.replace(/\*\*|`/g, "").trim();

const READY = /^(?:[-•>*]\s*)*READY\s*:\s*(yes|no)\b[\s—–:\-.,]*(.*)$/i;
const HEAD = /^(?:#+\s*)?Checks run\s*:?\s*(.*)$/i;
const BULLET = /^(?:[-•*]|\d+[.)])\s+(.+)$/;
/** `<command> → pass` (the first arrow wins), else `<command>: pass` / `<command> — fail`. */
const ARROW = /^(.*?)\s*(?:→|->|=>)\s*(pass(?:ed)?|ok|fail(?:ed)?)\b/i;
const OTHER = /^(.*\S)\s*(?::|—|–|\s-)\s*(pass(?:ed)?|ok|fail(?:ed)?)\b/i;

/** The checks Sarvi listed under `Checks run:` (the last such list in the reply). */
export function checksOf(text: string): CheckRun[] {
  const lines = text.split("\n").map(plain);
  let start = -1;
  for (let i = lines.length - 1; i >= 0; i--)
    if (HEAD.test(lines[i])) {
      start = i;
      break;
    }
  if (start < 0) return [];
  const out: CheckRun[] = [];
  const inline = HEAD.exec(lines[start])?.[1]?.trim();
  const items = inline ? [inline] : [];
  for (const line of lines.slice(start + 1)) {
    const b = BULLET.exec(line);
    if (!b) {
      if (!line && !items.length) continue;
      break;
    }
    items.push(b[1]);
  }
  for (const item of items) {
    if (/^none\b/i.test(item)) continue;
    const m = ARROW.exec(item) ?? OTHER.exec(item);
    const command = (m ? m[1] : item).trim().slice(0, 200);
    if (!command) continue;
    out.push({ command, ok: m ? !/^fail/i.test(m[2]) : null });
  }
  return out.slice(0, 20);
}

/** Read Sarvi's READY line (the last one) and its checks. */
export function readinessOf(text: string): Readiness {
  const checks = checksOf(text);
  let ready: boolean | null = null;
  let reason = "";
  const lines = text.split("\n").map(plain);
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = READY.exec(lines[i]);
    if (!m) continue;
    ready = m[1].toLowerCase() === "yes";
    reason = ready ? "" : m[2].replace(/\*+$/, "").trim().slice(0, 500);
    break;
  }
  // A "yes" next to a failed check is not ready: Sarvi's own proof says something failed.
  const failed = checks.filter((c) => c.ok === false);
  if (ready === true && failed.length) {
    ready = false;
    reason = `a check failed: ${failed.map((c) => c.command).join(", ")}`;
  }
  if (ready === false && !reason) reason = "Sarvi did not say why.";
  return { ready, reason, checks };
}

/** Plain-text list for the Sarvi chat / ticket comment. */
export function formatChecks(checks: CheckRun[]): string {
  if (!checks.length) return "🧪 Checks run: Sarvi listed none.";
  const mark = (ok: boolean | null) => (ok === true ? "✅ pass" : ok === false ? "❌ fail" : "• not said");
  return ["🧪 Checks run:", ...checks.map((c) => `${mark(c.ok)} — ${c.command}`)].join("\n");
}
