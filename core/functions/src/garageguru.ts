/**
 * GarageGuru app — "Forgot password" email link.
 *
 * GarageGuru workshops `user_<10 digits>@garageguru.local` ya synthetic email ne login kartat, mhanun
 * Firebase swatah reset email pathavu shakat nahi (address khota aahe). App login nastana ithe mobile
 * number pathavto; core `multisarv-mobileapps` madhe account shodhto, Firebase cha reset link banavto
 * ani to garage chya registered email (`admin/{uid}.contactEmail`) var SMTP ne pathavto.
 *
 * DEV-000233: number registered aahe ki nahi te caller la kalu naye — sagalyanna ekach uttar; lookup ani mail
 * nantar trigger madhe. Limits `resetLimit.ts` madhe.
 *
 * Secret: `SMTP_URL` (e.g. `smtps://no-reply%40multisarv.com:<app-password>@smtp.gmail.com:465`).
 */
import { createHash } from "node:crypto";

import type { App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import nodemailer from "nodemailer";

import { appForFirebaseProject, KEYS_SECRET } from "./projects.js";
import { callable, db, fail, now } from "./shared.js";

import { SMTP_URL } from "./mail.js";
import { clientIp, LIMITS, take } from "./resetLimit.js";
import { safeError, smtpSecrets } from "./resetLog.js";
// DEV-000222: sender display name is just "MultiSarv" (Garage Guru mails included); the address stays.
const MAIL_FROM = "MultiSarv <no-reply@multisarv.com>";

const FIREBASE_PROJECT = "multisarv-mobileapps";
/** Queue of accepted requests; `onGarageguruReset` sends the mail and removes the entry. */
const QUEUE = "garageguruResetQueue";
/** DEV-000233: the one answer every accepted request gets (the app gets `email` as before). */
const SAME_REPLY = { email: "your registered email" };

/** r***@multisarv.com — konacha email aahe te purna disu naye. */
const mask = (email: string) => {
  const [user, domain] = email.split("@");
  return `${user.slice(0, 1)}${"*".repeat(Math.max(user.length - 1, 3))}@${domain}`;
};

/**
 * Public (no login). It never looks the number up: it only applies the limits and queues the request, so the answer,
 * the error and the time taken do not depend on whether the number is registered.
 */
export const garageguruResetLink = callable<{ phone?: unknown }>(async (req) => {
  const digits = String(req.data?.phone ?? "").replace(/\D/g, "").slice(-10);
  if (digits.length !== 10) fail("invalid-argument", "badPhone");

  const ip = clientIp(req.rawRequest.headers["x-forwarded-for"], req.rawRequest.ip);
  const counters = db.collection("garageguruResets");
  const checks = [
    { ref: counters.doc(digits), limit: LIMITS.number },
    { ref: counters.doc(`ip_${createHash("sha256").update(ip).digest("hex")}`), limit: LIMITS.ip },
    { ref: counters.doc("all"), limit: LIMITS.all },
  ];

  const allowed = await db.runTransaction(async (tx) => {
    const snaps = await tx.getAll(...checks.map((c) => c.ref));
    const at = Date.now();
    const next = checks.map((c, i) => take(snaps[i].data(), c.limit, at));
    if (next.includes(null)) return false;
    checks.forEach((c, i) => tx.set(c.ref, next[i]!));
    tx.create(db.collection(QUEUE).doc(), { digits, at: now() });
    return true;
  });
  if (!allowed) fail("resource-exhausted", "tooSoon");
  return SAME_REPLY;
});

/**
 * Sends the mail for one queued request. Why it was not sent goes to the log only, never to the caller. Every unsent
 * mail is logged as "garageguru reset: not sent" (error = the send failed; warning = the account cannot get one).
 * A failed send is not retried: the queue entry is removed and the user asks again.
 */
export const onGarageguruReset = onDocumentCreated(
  { document: `${QUEUE}/{id}`, region: "asia-south1", secrets: [SMTP_URL, KEYS_SECRET] },
  async (event) => {
    const digits = String(event.data?.get("digits") ?? "");
    // No phone number in the log, not even in part: the request id and the time of the line identify it.
    const request = { request: event.params.id };
    try {
      const app = await appForFirebaseProject(FIREBASE_PROJECT);
      if (!app) return void logger.error("garageguru reset: not sent", { ...request, reason: "project not connected" });
      await mailResetLink(app, `user_${digits}@garageguru.local`, `mobile number ${digits}`);
    } catch (e) {
      const details = { ...request, ...safeError(e, smtpSecrets(SMTP_URL.value())) };
      // HttpsError = an expected reason from `mailResetLink` (not registered, disabled, no email).
      if (e instanceof HttpsError) logger.warn("garageguru reset: not sent", details);
      else logger.error("garageguru reset: not sent", details);
    } finally {
      await event.data?.ref.delete();
    }
  },
);

/**
 * Login email cha account shodhun reset link garage chya email var (app cha "Forgot password" ani
 * core panel → Garage Guru → Users donhi). `@garageguru.local` nasleli (console ne banavleli) login
 * swatah khari email aahe — mag tithech.
 */
export async function mailResetLink(app: App, loginEmail: string, label: string): Promise<{ uid: string; email: string }> {
  // Only "no such user" means not registered; any other failure is a real error and must be logged as one.
  const user = await getAuth(app)
    .getUserByEmail(loginEmail)
    .catch((e: { code?: string }) => {
      if (e.code !== "auth/user-not-found") throw e;
      return null;
    });
  if (!user) fail("not-found", "notRegistered");
  if (user!.disabled) fail("failed-precondition", "disabled");

  const store = getFirestore(app);
  const admin = (await store.collection("admin").doc(user!.uid).get()).data() ?? {};
  let to = String(admin.contactEmail ?? "").trim();
  if (!to && !loginEmail.endsWith("@garageguru.local")) to = loginEmail;
  if (!to) {
    const garageId = String(admin.garageId || `garage_${user!.uid}`);
    to = String((await store.collection("garages").doc(garageId).get()).get("contactEmail") ?? "").trim();
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) fail("failed-precondition", "noEmail");

  const link = await getAuth(app).generatePasswordResetLink(loginEmail);
  const name = String(admin.name || "there");

  // DEV-000233: a hanging mail server must fail before the function's 60 s limit, or the failed send is never logged.
  // nodemailer reads these from the URL's query only: with `{ url, ... }` it drops every other key.
  const url = SMTP_URL.value();
  const smtp = `${url}${url.includes("?") ? "&" : "?"}connectionTimeout=10000&greetingTimeout=10000&socketTimeout=20000`;
  await nodemailer.createTransport(smtp).sendMail({
    from: MAIL_FROM,
    to,
    subject: "Reset your Garage Guru password",
    text:
      `Hi ${name},\n\nWe received a request to reset the Garage Guru password for ${label}.\n\n` +
      `Open this link to choose a new password:\n${link}\n\n` +
      `After that, log in to the app with the new password.\n` +
      `If you did not ask for this, you can ignore this email.\n\n— Garage Guru`,
    html:
      `<p>Hi ${escapeHtml(name)},</p>` +
      `<p>We received a request to reset the Garage Guru password for <b>${escapeHtml(label)}</b>.</p>` +
      `<p><a href="${link}" style="display:inline-block;padding:10px 18px;background:#0f766e;color:#fff;border-radius:6px;text-decoration:none">Reset password</a></p>` +
      `<p>After that, log in to the app with the new password.</p>` +
      `<p style="color:#666">If you did not ask for this, you can ignore this email.</p>`,
  });

  return { uid: user!.uid, email: mask(to) };
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
