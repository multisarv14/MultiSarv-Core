/**
 * DEV-000268: one-time clean-up Ramshree asked for (2 Jan 2027, 12:35 pm IST): the Directors and Shareholders
 * entries made while testing Founder Hub (names below) are removed with their history. Real directors and
 * shareholders stay; only history lines that show a test name go. Pure matching here (tested in corpPurge.test.ts).
 */
export const TEST_NAMES = ["smita", "ram", "shyam", "pooja", "nikhil", "sumit"] as const;
export const PURGE_KINDS = ["directors", "shareholders"] as const;

const isTestName = (v: unknown) => typeof v === "string" && (TEST_NAMES as readonly string[]).includes(v.trim());

/** An archived record whose name is a test name. */
export const isTestRecord = (kind: string, d: { name?: unknown; archived?: unknown }) =>
  (PURGE_KINDS as readonly string[]).includes(kind) && d.archived === true && isTestName(d.name);

/** A history line of a directors / shareholders record that was made under, or renamed from, a test name. */
export function isTestHistory(h: { kind?: unknown; recordTitle?: unknown; changes?: unknown }, testRecordIds: Set<string>, recordId: string) {
  if (!(PURGE_KINDS as readonly string[]).includes(String(h.kind))) return false;
  if (testRecordIds.has(recordId)) return true;
  if (isTestName(h.recordTitle)) return true;
  const changes = Array.isArray(h.changes) ? (h.changes as { field?: unknown; from?: unknown; to?: unknown }[]) : [];
  return changes.some((c) => c.field === "name" && (isTestName(c.from) || isTestName(c.to)));
}
