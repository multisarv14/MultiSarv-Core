/**
 * Master's "Set password" (Settings → Users): the same rules as the server (`core/functions/src/adminPassword.ts`),
 * so the button stays off until the new password is fine. The server checks again; this only saves a round trip.
 */
export const passwordProblem = (v: string): "core.err.weakPassword" | "core.err.passwordSpaces" | null =>
  v.length < 8 || v.length > 128 ? "core.err.weakPassword" : v.trim() !== v ? "core.err.passwordSpaces" : null;
