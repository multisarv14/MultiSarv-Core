/**
 * DEV-000179: Sarvi tests a finished task on its preview build before the owner is asked to approve.
 *
 * Login: no password. The runner makes a short-lived Firebase custom token for one dedicated account
 * (`sarvi-tester`) and the preview's /test/ build signs in with it (`#sarvi-token=` in the URL hash, test builds only).
 * The account has NO custom claims (Firebase Auth is shared with live, so a `superAdmin` claim would reach live data);
 * it exists only in the TEST database, with the Developer role, which test mode already allows.
 *
 * Honest by design: when the test could not run (no browser, no login, project without test mode) the report says
 * "not tested" with the reason. A build pass is never reported as a test pass.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";

import { getApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

import { askJson } from "./claude.ts";
import { BUCKET, bucket, now } from "./firebase.ts";
import type { Project } from "./projects.ts";
import { q, run, sh, tail } from "./sh.ts";

/** Projects whose web app has the /test/ build with token sign-in. */
const TESTABLE = new Set(["multisarv"]);
export const TESTER_UID = "sarvi-tester";
const ROLE_ID = "sarvi-tester-role";
const TIMEOUT_MS = 8 * 60_000;

export interface UatItem {
  name: string;
  ok: boolean;
  detail: string;
}
export interface UatReport {
  /** `tested` = a browser really ran the steps. `false` = nothing was run (see `note`). */
  tested: boolean;
  passed: number;
  failed: number;
  items: UatItem[];
  note: string;
  /** DEV-000173: screenshot of the changed (or main) screen on the preview, in Storage. */
  shotUrl?: string;
}

interface Step {
  name: string;
  /** App route, e.g. `/tickets/dev`. */
  path: string;
  /** Texts that must be visible on the page (any case). */
  expectText: string[];
}

const skipped = (note: string): UatReport => ({ tested: false, passed: 0, failed: 0, items: [], note });

/** Test-database tester account + a one-hour custom token. No password exists. */
async function testerToken(): Promise<string> {
  const test = getFirestore(getApp(), "test");
  await test.doc(`roles/${ROLE_ID}`).set({ name: "Developer (Sarvi tester)", updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await test.doc(`admins/${TESTER_UID}`).set(
    {
      name: "Sarvi (tester)",
      email: "sarvi-tester@multisarv.invalid",
      role: "admin",
      roleId: ROLE_ID,
      active: true,
      // DEV-000246 (CEO's yes): so the Sarvi and "What Sarvi learned" pages open in the preview test. TEST database only.
      sarviAccess: true,
      projects: {},
      modules: { devTickets: ["view", "raise", "edit", "assign", "status"], clientTickets: ["view"], projectRegistry: ["view"] },
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  return getAuth().createCustomToken(TESTER_UID);
}

/** Steps from the change: a smoke check of the main screens plus what the diff touched. */
async function plan(p: Project, dir: string, summary: string): Promise<Step[]> {
  const base: Step[] = [{ name: "App opens and the tester is signed in", path: "/", expectText: [] }];
  try {
    const diff = (await sh(`git diff ${q(`${p.remotes[0]}/${p.branch}`)}...HEAD --stat`, dir)).out.slice(0, 6000);
    const r = await askJson<{ steps: Step[] }>(
      [
        "You plan an automated browser test for a web admin panel change that is already on a preview build.",
        "Return 2-6 steps. Each step opens ONE app route (path starting with /, no /test prefix) and lists 0-3 short texts that must be visible there when the change works.",
        "Only use routes that exist in src/App.tsx and texts that exist in the UI (src/i18n/messages). The test user is a Developer (not super admin): do not plan Settings or finance pages.",
        "Do not invent texts. When unsure, list no expected text — the step then only checks the page loads without an error.",
        `\n# Agent summary\n${summary.slice(0, 3000)}\n\n# Files changed\n${diff}`,
      ].join("\n"),
      {
        type: "object",
        properties: {
          steps: { type: "array", items: { type: "object", properties: { name: { type: "string" }, path: { type: "string" }, expectText: { type: "array", items: { type: "string" } } }, required: ["name", "path", "expectText"] } },
        },
        required: ["steps"],
      },
      dir,
      { read: true },
    );
    const extra = (r?.steps ?? []).filter((s) => s.path.startsWith("/") && !s.path.startsWith("//")).slice(0, 6);
    return [...base, ...extra];
  } catch {
    return base;
  }
}

/** Playwright, installed into a throw-away folder (never into the repo). */
export async function browser(): Promise<string> {
  const home = path.join(os.tmpdir(), "sarvi-uat-pw");
  fs.mkdirSync(home, { recursive: true });
  if (!fs.existsSync(path.join(home, "node_modules/playwright"))) {
    await run("npm init -y >/dev/null 2>&1; npm i --no-audit --no-fund playwright", home);
    await run("npx playwright install --with-deps chromium", home);
  }
  return home;
}

/** Runs inside the Playwright folder (plain JS, no repo imports). */
const SCRIPT = `
const { chromium } = require("playwright");
const [, , cfgPath] = process.argv;
const cfg = JSON.parse(require("fs").readFileSync(cfgPath, "utf8"));
(async () => {
  const b = await chromium.launch();
  const page = await b.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  const out = [];
  // signInWithCustomToken is async and the app may pass through /login first: wait (max 20s) until the URL has left
  // /login and stayed away for 1.5s. Only a page still on /login after that counts as "could not sign in".
  const onLogin = () => /\\/login/.test(page.url());
  const waitSignedIn = async () => {
    const end = Date.now() + 20000;
    let since = 0;
    while (Date.now() < end) {
      if (onLogin()) since = 0;
      else if (!since) since = Date.now();
      else if (Date.now() - since >= 1500) return true;
      await page.waitForTimeout(250);
    }
    return !onLogin();
  };
  await page.goto(cfg.base + "/#sarvi-token=" + cfg.token, { waitUntil: "load" });
  const signedIn = await waitSignedIn();
  for (const [i, s] of cfg.steps.entries()) {
    const before = errors.length;
    try {
      if (!signedIn) {
        out.push({ name: s.name, ok: false, detail: "Redirected to login: the tester could not sign in" });
        continue;
      }
      if (s.path !== "/") {
        await page.goto(cfg.base + s.path, { waitUntil: "load" });
        await waitSignedIn();
      }
      await page.waitForTimeout(2500);
      const text = (await page.locator("body").innerText()).toLowerCase();
      const login = onLogin();
      const missing = s.expectText.filter((t) => !text.includes(String(t).toLowerCase()));
      const errs = errors.slice(before);
      // DEV-000173: one screenshot — the first changed screen (or the main screen when only the smoke step exists).
      if (i === Math.min(1, cfg.steps.length - 1)) await page.screenshot({ path: cfg.shot }).catch(() => {});
      const ok = !login && missing.length === 0 && errs.length === 0;
      out.push({ name: s.name, ok, detail: login ? "Redirected to login: the tester could not sign in" : missing.length ? "Not visible: " + missing.join(", ") : errs.length ? "Page error: " + errs[0] : "OK" });
    } catch (e) {
      out.push({ name: s.name, ok: false, detail: String(e).slice(0, 200) });
    }
  }
  await b.close();
  console.log("UAT_RESULT " + JSON.stringify(out));
})().catch((e) => { console.error(e); process.exit(2); });
`;

/** DEV-000173: put the screenshot in Storage and return its link (undefined when none was taken). */
async function uploadShot(file: string, log: (l: string) => void): Promise<string | undefined> {
  if (!fs.existsSync(file)) return undefined;
  try {
    const dest = `ceo-shots/${Date.now()}-${randomUUID().slice(0, 8)}.png`;
    const token = randomUUID();
    await bucket().upload(file, { destination: dest, metadata: { contentType: "image/png", metadata: { firebaseStorageDownloadTokens: token } } });
    return `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(dest)}?alt=media&token=${token}`;
  } catch (e) {
    log(`⚠ screenshot upload: ${e instanceof Error ? e.message : e}`);
    return undefined;
  }
}

/**
 * Test the preview. Never throws: any trouble becomes a "not tested" report so the ticket still reaches UAT.
 */
export async function testPreview(p: Project, dir: string, previewUrl: string | null, summary: string, log: (l: string) => void): Promise<UatReport> {
  if (!previewUrl) return skipped("No web preview was built (mobile-only change): the APK needs a manual check.");
  if (!TESTABLE.has(p.id)) return skipped(`${p.name} has no test login for Sarvi yet: it needs a manual check.`);
  try {
    log("🧪 Sarvi tests the preview");
    const [token, steps, home] = await Promise.all([testerToken(), plan(p, dir, summary), browser()]);
    const cfg = path.join(os.tmpdir(), `sarvi-uat-${Date.now()}.json`);
    const script = path.join(home, "uat.cjs");
    const shot = path.join(os.tmpdir(), `sarvi-uat-${Date.now()}.png`);
    fs.writeFileSync(script, SCRIPT);
    fs.writeFileSync(cfg, JSON.stringify({ base: `${previewUrl.replace(/\/$/, "")}/test`, token, steps, shot }), { mode: 0o600 });
    try {
      const r = await sh(`timeout ${TIMEOUT_MS / 1000} node ${q(script)} ${q(cfg)}`, home);
      const line = r.out.split("\n").find((l) => l.startsWith("UAT_RESULT "));
      if (!line) return skipped(`The browser test did not finish: ${tail(r.out, 300)}`);
      const items = JSON.parse(line.slice("UAT_RESULT ".length)) as UatItem[];
      const failed = items.filter((i) => !i.ok).length;
      const shotUrl = await uploadShot(shot, log);
      return {
        tested: true,
        passed: items.length - failed,
        failed,
        items,
        shotUrl,
        note: "Checked screens open and show the expected text on the TEST database. Visual looks, mobile and data-changing actions are not covered.",
      };
    } finally {
      fs.rmSync(cfg, { force: true });
      fs.rmSync(shot, { force: true });
    }
  } catch (e) {
    return skipped(`The automatic test could not run: ${e instanceof Error ? e.message.slice(0, 300) : String(e)}`);
  }
}

/** Plain-text report for the Sarvi chat / ticket comment. */
export function formatReport(r: UatReport): string {
  if (!r.tested) return `🧪 Testing report: NOT tested automatically.\n${r.note}`;
  return [
    `🧪 Testing report: ${r.passed} passed, ${r.failed} failed.`,
    r.shotUrl ? `🖼 Preview screenshot: ${r.shotUrl}` : "🖼 Preview screenshot: not attached (the browser could not take one).",
    ...r.items.map((i) => `${i.ok ? "✅" : "❌"} ${i.name}${i.ok ? "" : ` — ${i.detail}`}`),
    r.note,
  ].join("\n");
}

export const uatFields = (r: UatReport) => ({ uatReport: { ...r, at: now() } });
