/**
 * Master sets a Core user's password (Settings → Users → key button → "Set password").
 * Pure checks only (no Firestore, no Auth), so they are unit-tested in `adminPassword.test.ts`.
 * The password itself is never logged, stored in Firestore, put in the audit log or sent back.
 */
import { SARVI_UID } from "./shared.js";

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

/** `null` = the new password is fine; otherwise the `core.err.*` key to show. Spaces are kept as typed (not trimmed). */
export function newPasswordProblem(v: unknown): string | null {
  if (typeof v !== "string") return "weakPassword";
  if (v.length < PASSWORD_MIN || v.length > PASSWORD_MAX) return "weakPassword";
  if (v.trim() !== v) return "passwordSpaces";
  return null;
}

/** May this account get a new password from Master? `null` = yes; otherwise the `core.err.*` key. */
export function setPasswordTargetProblem(uid: string, target: { exists: boolean; email?: string | null; disabled?: boolean }): string | null {
  // Sarvi is an AI agent: nobody signs in as it with a password.
  if (uid === SARVI_UID) return "sarviNoPassword";
  if (!target.exists || !target.email) return "adminNotFound";
  if (target.disabled) return "resetDisabledUser";
  return null;
}

/**
 * Sign the user out of every device after the change, so only the new password works from now on.
 * Not for Master's own account: that would sign out the screen that just made the change.
 */
export const signOutAfterSet = (byUid: string, uid: string) => byUid !== uid;
