/**
 * DEV-000231: the Master role belongs to one account (Ramshree). Approving Sarvi's work is Master only, so a deploy must
 * not go out while that account cannot approve. `scripts/check-master.mjs` runs this before every backend deploy.
 * Pure (no Firestore), so it is unit-tested.
 */
export const MASTER_EMAIL = "r@multisarv.com";
const MASTER_NAME = /ramshree|रामश्री/i;

/** `null` = the account is ready; otherwise why not. The text carries no names or emails (it goes into deploy logs). */
export function masterProblem(accounts: { name?: unknown; email?: unknown; role?: unknown; active?: unknown }[]): string | null {
  const own = accounts.filter((a) => a.email === MASTER_EMAIL);
  if (!own.length) return "no user in `admins` has the Master email (MASTER_EMAIL).";
  const master = own.filter((a) => a.role === "master");
  if (!master.length) return "the account with the Master email does not have the Master role.";
  const active = master.filter((a) => a.active === true);
  if (!active.length) return "the Master account is disabled.";
  if (!active.some((a) => MASTER_NAME.test(String(a.name ?? "")))) return "the Master account is not named Ramshree.";
  return null;
}
