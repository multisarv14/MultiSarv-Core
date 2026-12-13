/**
 * Shared mail transport secret. Lives here (not in garageguru.ts) so Billing, activity digests and
 * Garage Guru can all use it, and the Garage Guru reset mail can later move out of Core.
 * Secret: `SMTP_URL`. Sender addresses are plain constants in each file (no deploy params).
 */
import { defineSecret } from "firebase-functions/params";

export const SMTP_URL = defineSecret("SMTP_URL");
