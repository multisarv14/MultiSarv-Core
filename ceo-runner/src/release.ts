/**
 * Preview, deploy, APK, web live — sagle commands `projects.json` madhun.
 *  - Web preview: Firebase Hosting preview channel (7 divas, phone var ughadto; live la hat nahi).
 *  - Mobile preview: release APK (arm64) → core Storage → download link.
 */
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { apkVersionFlags } from "./apkVersion.ts";
import { channelOf, channelsToDelete, hostingSite, type Channel } from "./channels.ts";
import { bucket, BUCKET, db } from "./firebase.ts";
import { fetchCopyFiles, isAndroidFile, requireEnvFiles, type Project } from "./projects.ts";
import { q, run, sh, tail } from "./sh.ts";
import { testFunctionDeploys } from "./testBackend.ts";
import { browser } from "./uat.ts";

type Log = (line: string) => void;

/** Checks (typecheck / analyze) — pahila fail zalela output parat, sagle pass tar null. */
export async function runChecks(p: Project, dir: string, log: Log): Promise<string | null> {
  for (const cmd of p.checks ?? []) {
    log(`✔︎ ${cmd}`);
    const r = await sh(cmd, dir, undefined, { untrusted: true });
    if (r.code !== 0) return `\`${cmd}\` fail:\n${tail(r.out, 3000)}`;
  }
  return null;
}

/**
 * Repo madhe `firebase.json` nasel ani `web.public` dila tar SPA cha tatpurta config — deploy purta,
 * nantar kadhto (git madhe jau naye).
 */
async function withHosting<T>(p: Project, dir: string, fn: () => Promise<T>): Promise<T> {
  const file = path.join(dir, "firebase.json");
  if (fs.existsSync(file) || !p.web?.public) return fn();
  const hosting = { public: p.web.public, ignore: ["firebase.json", "**/.*", "**/node_modules/**"], rewrites: [{ source: "**", destination: "/index.html" }] };
  fs.writeFileSync(file, `${JSON.stringify({ hosting }, null, 2)}\n`);
  try {
    return await fn();
  } finally {
    fs.rmSync(file, { force: true });
  }
}

/** The site previews are deployed to (DEV-000236: list / delete must look at that same site). */
function siteOf(p: Project, dir: string) {
  const file = path.join(dir, "firebase.json");
  return hostingSite(p.web!, fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null);
}

const siteArg = (site: string | undefined) => (site ? ` --site ${q(site)}` : "");

/** Every preview channel of the site (not `live`). */
async function listChannels(p: Project, dir: string): Promise<Channel[]> {
  const site = siteArg(siteOf(p, dir));
  const out = await withHosting(p, dir, () => run(`firebase hosting:channel:list --project ${q(p.web!.firebaseProject)}${site} --json`, dir));
  const json = JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1));
  const list: { name?: string; createTime?: string; updateTime?: string }[] = json?.result?.channels ?? [];
  return list.map((c) => ({ name: (c.name ?? "").split("/").pop() ?? "", updated: Date.parse(c.updateTime ?? c.createTime ?? "") || 0 })).filter((c) => c.name !== "live");
}

async function deleteChannel(p: Project, dir: string, channel: string) {
  const site = siteArg(siteOf(p, dir));
  await withHosting(p, dir, () => run(`firebase hosting:channel:delete ${q(channel)} --project ${q(p.web!.firebaseProject)}${site} --force`, dir));
}

/** Before a new preview: delete old channels so the 50-channel quota is not reached (rules in `channels.ts`). Best effort. */
async function pruneChannels(p: Project, dir: string, keep: string, log: Log) {
  try {
    const all = await listChannels(p, dir);
    const tasks = await db.collection("ceoTasks").select("ticketId").get();
    const closed = await db.collection("tickets").where("status", "==", "closed").select().get();
    const old = channelsToDelete(all, tasks.docs.map((d) => ({ id: d.id, ticketId: d.get("ticketId") })), new Set(closed.docs.map((d) => d.id)), keep);
    let left = all.length;
    for (const name of old) {
      try {
        await deleteChannel(p, dir, name);
      } catch (e) {
        log(`⚠ preview channel ${name} not deleted: ${(e as Error).message.slice(0, 300)}`);
        continue;
      }
      left--;
      log(`🧹 deleted preview channel ${name} (ticket Closed / Discarded)`);
    }
    log(`preview channels in use: ${left} of 50`);
  } catch (e) {
    log(`⚠ preview channel cleanup skipped: ${(e as Error).message.slice(0, 300)}`);
  }
}

export async function webPreview(p: Project, dir: string, taskId: string, log: Log): Promise<string> {
  const web = p.web!;
  await requireEnvFiles(p, dir, log);
  const channel = channelOf(taskId);
  await pruneChannels(p, dir, channel, log);
  log(`🌐 preview channel ${channel}`);
  const only = web.only ? ` --only ${q(web.only)}` : "";
  // PROD_REF=HEAD: `scripts/build-hosting.sh` otherwise builds the site root from origin/main, so a preview
  // would show the OLD app at `/` and the task's change only under `/test/`. Other projects ignore the variable.
  const out = await withHosting(p, dir, () => run(`PROD_REF=HEAD firebase hosting:channel:deploy ${q(channel)} --project ${q(web.firebaseProject)} --expires 7d --json${only}`, dir)).catch((e: Error) => {
    if (/429|quota|too many channels|RESOURCE_EXHAUSTED/i.test(e.message)) {
      throw new Error(`Preview quota is full: Firebase Hosting allows only 50 preview channels per site (${siteOf(p, dir) ?? web.firebaseProject}) and none could be freed automatically. Delete old preview channels, then send the ticket again.`);
    }
    throw e;
  });
  const url = out.match(new RegExp(`https://[^\\s"]+--${channel}-[^\\s"]+\\.web\\.app`))?.[0];
  if (!url) throw new Error(`Preview URL milala nahi:\n${tail(out, 1000)}`);
  return url;
}

/** Web live — production hosting. */
export async function webLive(p: Project, dir: string, log: Log) {
  const web = p.web!;
  await requireEnvFiles(p, dir, log);
  log("🚀 hosting deploy");
  await withHosting(p, dir, () => run(`firebase deploy --only ${q(web.only ? `hosting:${web.only}` : "hosting")} --project ${q(web.firebaseProject)}`, dir));
  // The project's own live address (liveCheck) first: the default <project>.web.app can be a different, empty site (e.g. Core is on multisarv-admin).
  await checkLivePage(p.liveCheck?.[0] ?? `https://${web.only ?? web.firebaseProject}.web.app`, log);
}

/**
 * DEV-000174: after a web deploy open the live URL in a browser. A blank page or a console / page error
 * (e.g. Firebase auth/invalid-api-key) fails the step, so a broken release is never reported as live.
 * If the browser itself cannot start, only a warning is logged (the deploy did happen); a page that was opened is always judged.
 */
export async function checkLivePage(url: string, log: Log) {
  log(`🔎 live page check ${url}`);
  let out = "";
  try {
    const home = await browser();
    const script = path.join(home, "live-check.cjs");
    fs.writeFileSync(
      script,
      `const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const page = await b.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 200)); });
  await page.goto(process.argv[2], { waitUntil: "load", timeout: 45000 });
  await page.waitForTimeout(4000);
  const text = (await page.locator("body").innerText()).trim();
  const kids = await page.evaluate(() => document.body.querySelectorAll("*:not(script):not(style):not(noscript)").length);
  await b.close();
  console.log("LIVE_RESULT " + JSON.stringify({ chars: text.length, kids, errors: errors.slice(0, 3) }));
})().catch((e) => { console.error(e); process.exit(2); });
`,
    );
    out = (await sh(`timeout 120 node ${q(script)} ${q(url)}`, home)).out;
  } catch (e) {
    log(`⚠ live page check could not run: ${e instanceof Error ? e.message.slice(0, 200) : String(e)}`);
    return;
  }
  const line = out.split("\n").find((l) => l.startsWith("LIVE_RESULT "));
  if (!line) {
    log(`⚠ live page check did not finish: ${tail(out, 300)}`);
    return;
  }
  const r = JSON.parse(line.slice("LIVE_RESULT ".length)) as { chars: number; kids: number; errors: string[] };
  const blank = r.chars === 0 && r.kids <= 1;
  if (blank || r.errors.length) {
    throw new Error(`Live page check failed for ${url}: ${blank ? "the page is blank. " : ""}${r.errors.length ? `Console errors: ${r.errors.join(" | ")}` : ""}`.trim());
  }
}

/**
 * Release APK build karun core Storage var. `preview` = fakt arm64 (lahan, lavkar);
 * production = sagle ABIs (universal).
 */
export async function buildApk(p: Project, dir: string, taskId: string, kind: "preview" | "release", log: Log): Promise<string> {
  const appDir = path.join(dir, p.mobile!.dir);
  const abi = kind === "preview" ? " --target-platform android-arm64" : "";
  // Production APK: app config (.env.local) is required. The Android signing files are optional for now: if they are
  // missing, gradle signs with the debug key (fine for testing, NOT for the Play Store) and a warning is logged.
  if (kind === "release") {
    await requireEnvFiles(p, dir, log, "web");
    const signing = (p.copy ?? []).filter(isAndroidFile);
    if (signing.length) {
      await fetchCopyFiles({ ...p, copy: signing }, dir, log);
      const missing = signing.filter((rel) => !fs.existsSync(path.join(dir, rel)));
      if (missing.length) log(`⚠ signing file missing (${missing.join(", ")}): this APK is signed with the DEBUG key, so it cannot go to the Play Store. Upload it with: npm run upload-file -- ${p.id} <file>`);
    }
  }
  // DEV-000265: a higher build number every time (so the APK installs as an update and its build shows in the app).
  const pubspec = path.join(appDir, "pubspec.yaml");
  const version = apkVersionFlags(fs.existsSync(pubspec) ? fs.readFileSync(pubspec, "utf8") : null);
  log(`📦 flutter build apk --release${abi}${version}`);
  // GitHub runners share IPs: Maven Central / Gradle Plugin Portal sometimes answer 429 (Too Many Requests) and
  // Gradle gives up at once. Network errors get two more tries after a pause; other build errors fail right away.
  for (let attempt = 1; ; attempt++) {
    try {
      await run(`flutter build apk --release${abi}${version}`, appDir);
      break;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (attempt >= 3 || !/429|Too Many Requests|Could not GET|Could not resolve|downloading artifacts from the network/i.test(msg)) throw e;
      log(`🔁 Gradle download fail (network) — ${attempt * 60} s nantar punha (${attempt + 1}/3)`);
      await new Promise((r) => setTimeout(r, attempt * 60_000));
    }
  }
  const file = path.join(appDir, "build/app/outputs/flutter-apk/app-release.apk");
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
  const dest = `ceo/${taskId}/${p.id}-${kind}-${stamp}.apk`;
  const token = randomUUID();
  log("☁️ APK upload");
  await bucket().upload(file, {
    destination: dest,
    metadata: {
      contentType: "application/vnd.android.package-archive",
      contentDisposition: `attachment; filename="${p.id}-${kind}.apk"`,
      metadata: { firebaseStorageDownloadTokens: token },
    },
  });
  return `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(dest)}?alt=media&token=${token}`;
}

/**
 * Approve nantar — badallelya files nusar backend deploy. Kay chalavla te parat.
 *
 * `holdRules` (DEV-000168): the rules part of each command (`firestore:rules`, `storage`) is NOT published now; it is
 * returned in `held` and goes live with "Web live", together with the website that matches it. The rest of the command
 * (functions, and Firestore indexes, which only add and never break the live website) still runs now.
 * Every command that publishes `firestore:rules` also publishes `firestore:indexes`.
 */
export async function deployBackend(p: Project, dir: string, files: string[], log: Log, holdRules = false, from?: string, pauseBefore = 0): Promise<{ ran: string[]; held: string[] }> {
  const ran: string[] = [];
  const held: string[] = [];
  const deploys = matchingDeploys(p, files);
  if (deploys.length) await requireEnvFiles(p, dir, log);
  let paused = false;
  for (const d of deploys) {
    const cmd = withIndexes(d.run);
    const { now, later } = holdRules ? splitRules(cmd) : { now: cmd, later: null };
    if (later) {
      log(`⏸ held until Web live: ${later}`);
      held.push(later);
    }
    if (!now) continue;
    const cmds = await planFunctions(dir, now, from, log);
    for (const [i, c] of cmds.entries()) {
      // Rollback: the per-minute write quota of Cloud Run must be free again before the same deploy runs a second time.
      if (pauseBefore && !paused) {
        paused = true;
        log(`⏳ waiting ${pauseBefore / 1000} s so the per-minute deploy quota is free again`);
        await sleep(pauseBefore);
      } else if (i > 0) {
        log(`⏳ ${GROUP_PAUSE_MS / 1000} s pause before the next group of functions`);
        await sleep(GROUP_PAUSE_MS);
      }
      log(`🚀 ${c}`);
      await runDeploy(c, dir, log);
      ran.push(c);
    }
  }
  await functionsToTest(dir, ran, log);
  return { ran, held };
}

/**
 * Same server code to the Test mode codebase (`firebase.test.json`) after live functions were deployed, so Test mode
 * never runs older code than live. A failure here only warns: live is already done and stays as it is.
 */
export async function functionsToTest(dir: string, ran: string[], log: Log): Promise<void> {
  for (const cmd of testFunctionDeploys(ran, (sub) => fs.existsSync(path.join(dir, sub, "firebase.test.json")))) {
    try {
      log(`⏳ ${GROUP_PAUSE_MS / 1000} s pause, then Test mode functions`);
      await sleep(GROUP_PAUSE_MS);
      log(`🧪 ${cmd}`);
      await runDeploy(cmd, dir, log);
      log("✔ Test mode functions updated");
    } catch (e) {
      log(`⚠ live is deployed, but Test mode functions were not updated: ${(e as Error).message.slice(0, 600)}`);
    }
  }
}

// ── Deploy quota (Cloud Run "WritePerMinutePerProjectRegion") ─────────
//
// A deploy of 100+ functions at once hits the Cloud Run write quota and many functions fail with "Failed to update
// function"; the rollback then ran the same big deploy straight away and failed the same way. So: deploy only the
// functions that changed, in groups of 15 with a pause, retry on a quota error, and keep the FIRST error lines.

export const DEPLOY_GROUP = 15;
export const GROUP_PAUSE_MS = 60_000;
export const QUOTA_RETRY_MS = 90_000;
export const QUOTA_RETRIES = 3;
/** Pass as `pauseBefore` of `deployBackend` for an automatic rollback deploy. */
export const ROLLBACK_PAUSE_MS = 90_000;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const QUOTA_RE = /quota|429|RESOURCE_EXHAUSTED/i;

/** The first 12 distinct error lines of a deploy output (all lines if none looks like an error). */
function firstErrors(out: string): string {
  const lines = out.split("\n").map((l) => l.trim()).filter(Boolean);
  const bad = [...new Set(lines.filter((l) => /error|failed|quota|RESOURCE_EXHAUSTED|\b429\b/i.test(l)))];
  return (bad.length ? bad : lines).slice(0, 12).join("\n").slice(0, 2000);
}

/**
 * DEV-000206 (8): a failure that has nothing to do with the ticket's code — the Cloud Run / API quota or a network
 * problem. The code is NOT rolled back for it (the deploy is retried instead).
 */
export const isInfraError = (msg: string) => QUOTA_RE.test(msg) || /ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|\b50[234]\b|Service Unavailable|Failed to connect|Could not resolve host/i.test(msg);

/** The failure keeps the first error lines (the real reason) and a few last lines, not only the tail. */
function deployError(cmd: string, code: number, out: string): Error {
  const lines = out.split("\n").map((l) => l.trim()).filter(Boolean);
  const bad = [...new Set(lines.filter((l) => /error|failed|quota|RESOURCE_EXHAUSTED|\b429\b/i.test(l)))];
  const first = firstErrors(out);
  const last = lines.slice(-6).join("\n").slice(-700);
  return new Error(`\`${cmd}\` fail (${code}): ${(bad[0] ?? lines[0] ?? "").slice(0, 200)}\nFirst errors:\n${first}\nLast lines:\n${last}`);
}

/**
 * Safety net for a name the function list got wrong: Firebase stops the WHOLE command with "No function matches the
 * filter: core:testApi" when one `--only functions:core:x` names a function the codebase does not export. Returns the
 * command without those filters (null = the output names none of them, or nothing is left to deploy: "" ).
 */
export function dropUnmatched(cmd: string, out: string): { cmd: string; dropped: string[] } | null {
  const bad = [...out.matchAll(/No function matches the filter:?\s*["'`]?([\w:-]+)/gi)].map((m) => m[1]);
  const only = onlyList(cmd);
  if (!bad.length || !only) return null;
  const dropped = only.filter((o) => bad.some((b) => o === `functions:${b}` || o.endsWith(`:${b}`)));
  if (!dropped.length) return null;
  const rest = only.filter((o) => !dropped.includes(o));
  return { cmd: rest.length ? withOnly(cmd, rest) : "", dropped };
}

/** Run one deploy command. A quota / 429 / RESOURCE_EXHAUSTED failure waits 90 s and retries the same command up to 3 times. */
async function runDeploy(cmd: string, dir: string, log: Log): Promise<void> {
  for (let attempt = 0, skips = 0; ; attempt++) {
    const r = await sh(cmd, dir);
    if (r.code === 0) return;
    const fixed = skips < 5 ? dropUnmatched(cmd, r.out) : null;
    if (fixed) {
      skips++;
      log(`⚠ not exported by the functions codebase, so not deployed: ${fixed.dropped.join(", ")} — the same deploy again without them`);
      if (!fixed.cmd) return;
      cmd = fixed.cmd;
      attempt--;
      continue;
    }
    // DEV-000206 (2): GitHub Actions keeps only the tail of a long output, so the FIRST error lines are written to the log here.
    log(`✘ deploy failed (exit ${r.code}) — first error lines:\n${firstErrors(r.out)}`);
    if (attempt >= QUOTA_RETRIES || !QUOTA_RE.test(r.out)) throw deployError(cmd, r.code, r.out);
    log(`🔁 deploy quota error — waiting ${QUOTA_RETRY_MS / 1000} s, then the same deploy again (${attempt + 2}/${QUOTA_RETRIES + 1})`);
    await sleep(QUOTA_RETRY_MS);
  }
}

const FN_KIND = "callable|baseCallable|onSchedule|onDocument\\w*|onRequest|onCall|onObject\\w*|onMessage\\w*";
const FN_EXPORT = new RegExp(`^export const (\\w+)\\s*=\\s*(?:${FN_KIND})\\b`, "gm");
const FN_KIND_ONLY = new RegExp(`^(${FN_KIND})$`);
const OTHER_CALL = /^export const \w+\s*=\s*([A-Za-z_][\w.]*)\s*[<(]/gm;
const NOT_FUNCTIONS = new Set(["defineSecret", "defineString", "defineInt", "defineBoolean", "getAuth", "getFirestore", "getStorage"]);
// Plain helpers and values, never a Cloud Function: `export const f = async (…) =>`, `export const M = Object.fromEntries(…)`.
// Before this, one such export made the whole function list unreadable, so every deploy fell back to ALL 180+ functions
// in ONE command and hit the Cloud Run write quota (GCP logs, Dec 2026).
const NOT_FUNCTION_CALL = /^(async|function|new|(Object|Array|JSON|Math|Number|String|Boolean|Promise|Symbol|Date|Reflect)(\..+)?)$/;

/** Function names exported in a source text; null = it has an export that may be a function we cannot name. */
export function functionNames(text: string): string[] | null {
  for (const m of text.matchAll(OTHER_CALL)) {
    if (!NOT_FUNCTIONS.has(m[1]) && !NOT_FUNCTION_CALL.test(m[1]) && !FN_KIND_ONLY.test(m[1])) return null;
  }
  return [...text.matchAll(FN_EXPORT)].map((m) => m[1]);
}

/**
 * Names of the functions that changed between `from` and HEAD, or null = deploy all (shared files, package.json,
 * index.ts, a removed function, a deleted file, or anything that cannot be worked out).
 */
async function changedFunctions(dir: string, sub: string, from: string): Promise<string[] | null> {
  const diff = await sh(`git diff --name-only ${q(from)} HEAD`, dir);
  if (diff.code !== 0) return null;
  const fnDir = path.posix.join(sub, "functions");
  const srcDir = `${fnDir}/src/`;
  const show = async (ref: string, f: string) => {
    const r = await sh(`git show ${q(`${ref}:${f}`)}`, dir);
    return r.code === 0 ? r.out : null;
  };
  const names = new Set<string>();
  for (const f of diff.out.split("\n").filter(Boolean)) {
    if (isRulesFile(f)) continue;
    if (f === path.posix.join(sub, "firebase.json") || f === path.posix.join(sub, ".firebaserc")) return null;
    if (!f.startsWith(`${fnDir}/`)) continue;
    if (!f.startsWith(srcDir)) {
      if (/\.md$/.test(f)) continue;
      return null; // package.json, lock file, tsconfig, scripts…
    }
    if (!f.endsWith(".ts") || f.endsWith(".test.ts")) continue;
    const file = f.slice(srcDir.length);
    if (file.includes("/") || file === "index.ts") return null;
    const base = file.replace(/\.ts$/, "");
    // Imported by another file → shared code, any function may use it.
    const importer = new RegExp(`["']\\./${base}(\\.js|\\.ts)?["']`);
    for (const other of fs.readdirSync(path.join(dir, srcDir))) {
      if (other === file || other === "index.ts" || !other.endsWith(".ts") || other.endsWith(".test.ts")) continue;
      if (importer.test(fs.readFileSync(path.join(dir, srcDir, other), "utf8"))) return null;
    }
    const [oldText, newText] = [await show(from, f), await show("HEAD", f)];
    if (oldText === null || newText === null) return null;
    const [oldNames, newNames] = [functionNames(oldText), functionNames(newText)];
    if (!oldNames || !newNames || oldNames.some((n) => !newNames.includes(n))) return null;
    newNames.forEach((n) => names.add(n));
  }
  return [...names];
}

/**
 * DEV-000206 (1): every function the deployed codebase exports, for the "deploy all" fallback (index.ts, package.json, a
 * shared file or a removed function changed). Deploying them all in ONE command hits the Cloud Run write quota, so the
 * fallback is batched like a normal deploy. null = some export cannot be named (the caller then keeps the single command).
 *
 * Only functions reachable from `src/index.ts` count (its own exports, `export * from "./x.js"` and
 * `export { a, b as c } from "./x.js"`). A file that index.ts does not re-export, such as testEnv.ts (`testApi`,
 * `testRegSyncRun`, test codebase only), is not deployed, and naming it in `--only functions:core:testApi` makes Firebase
 * stop the whole deploy with "No function matches the filter" (DEV-000244 Make Live, 30 Dec 2026).
 * No index.ts → every .ts file, as before.
 */
export function allFunctionNames(dir: string, sub: string): string[] | null {
  const srcDir = path.join(dir, sub, "functions", "src");
  const names = new Set<string>();
  const read = (file: string) => fs.readFileSync(path.join(srcDir, file), "utf8");
  const local = (spec: string) => (spec.startsWith("./") ? `${spec.slice(2).replace(/\.(js|ts)$/, "")}.ts` : null);
  const seen = new Set<string>();
  const follow = (file: string): boolean => {
    if (seen.has(file)) return true;
    seen.add(file);
    if (!fs.existsSync(path.join(srcDir, file))) return false;
    const text = read(file);
    const own = functionNames(text);
    if (!own) return false;
    own.forEach((n) => names.add(n));
    for (const m of text.matchAll(/^export \* from ["']([^"']+)["']/gm)) {
      const f = local(m[1]);
      if (!f || !follow(f)) return false;
    }
    for (const m of text.matchAll(/^export \{([^}]*)\} from ["']([^"']+)["']/gm)) {
      const f = local(m[2]);
      if (!f || !fs.existsSync(path.join(srcDir, f))) return false;
      const defined = functionNames(read(f));
      if (!defined) return false;
      for (const part of m[1].split(",").map((x) => x.trim()).filter(Boolean)) {
        const [orig, alias] = part.split(/\s+as\s+/).map((x) => x.trim());
        if (defined.includes(orig)) names.add(alias || orig);
      }
    }
    return true;
  };
  try {
    if (fs.existsSync(path.join(srcDir, "index.ts"))) return follow("index.ts") && names.size ? [...names] : null;
    const walk = (d: string): boolean => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, e.name);
        if (e.isDirectory()) {
          if (!walk(f)) return false;
        } else if (e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") && !e.name.endsWith(".d.ts")) {
          const found = functionNames(fs.readFileSync(f, "utf8"));
          if (!found) return false;
          found.forEach((n) => names.add(n));
        }
      }
      return true;
    };
    return walk(srcDir) && names.size ? [...names] : null;
  } catch {
    return null;
  }
}

/** Live functions of a project that the source no longer has (they would abort a non-interactive deploy without --force). */
export async function missingFromSource(dir: string, cmd: string, log: Log): Promise<string[]> {
  const project = cmdProject(cmd);
  const sub = cmdDir(cmd);
  const source = allFunctionNames(dir, sub);
  if (!project || !source) return [];
  const r = await sh(`cd ${q(sub)} && firebase functions:list --project ${q(project)} --json`, dir);
  if (r.code !== 0) return [];
  try {
    const live = (JSON.parse(r.out.slice(r.out.indexOf("{"))).result as { id?: string }[] | undefined) ?? [];
    const missing = live.map((f) => String(f.id ?? "")).filter((id) => id && !source.includes(id));
    if (missing.length) log(`⚠ ${missing.length} live function(s) are not in the source: ${missing.join(", ")} — the deploy goes on (--force); delete them by hand if they are not needed.`);
    return missing;
  } catch {
    return [];
  }
}

/** `core:` when the functions in `<sub>/firebase.json` live in a named codebase, else "". */
export function functionsCodebase(dir: string, sub: string): string {
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(dir, sub, "firebase.json"), "utf8")) as { functions?: unknown };
    const list = Array.isArray(cfg.functions) ? cfg.functions : cfg.functions ? [cfg.functions] : [];
    const c = (list as { codebase?: string }[]).find((f) => f && typeof f === "object" && f.codebase && f.codebase !== "default")?.codebase;
    return c ? `${c}:` : "";
  } catch {
    return "";
  }
}

/**
 * `firebase deploy --only functions,…` → only the changed functions (`functions:a,functions:b`) plus the other parts
 * (rules, indexes, storage) in the first command; more than 15 functions → groups of 15. Any other command, or a case
 * that cannot be narrowed, stays as it is. Returns the commands to run in order (empty = nothing to deploy).
 */
async function planFunctions(dir: string, cmd: string, from: string | undefined, log: Log): Promise<string[]> {
  const only = onlyList(cmd);
  if (!from || !isFirebaseDeploy(cmd) || !only?.includes("functions")) return [cmd];
  let names: string[] | null = null;
  try {
    names = await changedFunctions(dir, cmdDir(cmd), from);
  } catch (e) {
    log(`⚠ could not work out the changed functions (${(e as Error).message.slice(0, 200)}) — deploying all`);
  }
  if (!names) {
    // Deploy-all fallback (shared file, index.ts, package.json, a removed function): still in groups of 15 with a pause.
    names = allFunctionNames(dir, cmdDir(cmd));
    if (!names) {
      log("⚠ deploying all functions in ONE command (shared files / index changed and the function list could not be read) — this may hit the Cloud Run write quota");
      return [cmd];
    }
    log(`ℹ all ${names.length} functions are deployed (shared files, package.json or index changed, or a function was removed), in groups of ${DEPLOY_GROUP}`);
    await missingFromSource(dir, cmd, log).catch(() => []);
  }
  const rest = only.filter((o) => o !== "functions");
  if (!names.length && !rest.length) {
    log("ℹ no function changed — functions are not deployed");
    return [];
  }
  // A named codebase in firebase.json (Core: "core") must be part of the filter: `functions:core:name`. Plain `functions:name` fails with "No function matches given --only filters".
  const prefix = functionsCodebase(dir, cmdDir(cmd));
  const groups: string[][] = [];
  for (let i = 0; i < names.length; i += DEPLOY_GROUP) groups.push(names.slice(i, i + DEPLOY_GROUP).map((n) => `functions:${prefix}${n}`));
  if (!groups.length) groups.push([]);
  if (names.length) log(`ℹ ${names.length} changed function(s) in ${groups.length} group(s): ${names.join(", ")}`);
  return groups.map((g, i) => withOnly(cmd, i === 0 ? [...g, ...rest] : g));
}

// ── Safe deploy (DEV-000168) ─────────────────────────────────────────
//
// What went wrong on DEV-000167: "Deploy" published new Firestore rules right away, but the website that matched
// them waits for the separate "Web live" button, so the OLD website ran against the NEW rules and lost access.
// The deploy also skipped Firestore indexes, and the new rules were never tried before production.
// The helpers below keep rules, indexes and the website together, and try the rules first.

/** Firestore / Storage rules or index files. A change to one of these can break the website that is live now. */
export const isRulesFile = (f: string) => /(^|\/)(firestore\.rules|storage\.rules|firestore\.indexes\.json)$/.test(f);

/** `--only a,b,c` of a `firebase deploy` command (null = no `--only`, so it deploys everything in firebase.json). */
function onlyList(cmd: string): string[] | null {
  const m = cmd.match(/--only[ =](['"]?)([^\s'"]+)\1/);
  return m ? m[2].split(",").filter(Boolean) : null;
}

function withOnly(cmd: string, only: string[]): string {
  return cmd.replace(/--only[ =](['"]?)([^\s'"]+)\1/, `--only ${only.join(",")}`);
}

const isFirebaseDeploy = (cmd: string) => /\bfirebase\s+deploy\b/.test(cmd);

/** The command publishes Firestore or Storage rules (or indexes). */
export function publishesRules(cmd: string): boolean {
  if (!isFirebaseDeploy(cmd)) return false;
  const only = onlyList(cmd);
  if (!only) return true;
  return only.some((o) => o === "firestore" || o.startsWith("firestore:") || o === "storage" || o.startsWith("storage:"));
}

/**
 * A command that publishes `firestore:rules` must publish `firestore:indexes` too — otherwise a new query that
 * needs a new index fails ("A Firestore index is needed") the moment the matching website goes live.
 */
export function withIndexes(cmd: string): string {
  const only = onlyList(cmd);
  if (!isFirebaseDeploy(cmd) || !only || !only.includes("firestore:rules")) return cmd;
  if (only.includes("firestore") || only.includes("firestore:indexes")) return cmd;
  return withOnly(cmd, only.map((o) => (o === "firestore:rules" ? "firestore:rules,firestore:indexes" : o)));
}

/** Folder a deploy command runs in (`cd core && firebase deploy …` → `core`), relative to the repo. */
function cmdDir(cmd: string): string {
  return cmd.match(/^\s*cd\s+(['"]?)([^\s'"&;]+)\1\s*&&/)?.[2] ?? ".";
}

/** `--project <id>` of a command. */
export const cmdProject = (cmd: string) => cmd.match(/--project[ =](['"]?)([^\s'"]+)\1/)?.[2] ?? null;

/** Deploy commands whose `when` matches one of the files. */
export const matchingDeploys = (p: Project, files: string[]) => (p.deploy ?? []).filter((d) => files.some((f) => f.startsWith(d.when)));

/**
 * Rules "check" before a preview or a merge: `firebase deploy --dry-run` of only the rules and indexes. Firebase
 * compiles the rules on its server and validates the indexes, and nothing is published. Returns the failure (like
 * `runChecks`) or null. Only runs when a rules / index file changed.
 */
export async function checkRules(p: Project, dir: string, files: string[], log: Log): Promise<string | null> {
  if (!files.some(isRulesFile)) return null;
  for (const d of matchingDeploys(p, files)) {
    if (!publishesRules(d.run)) continue;
    const project = cmdProject(d.run);
    if (!project) continue;
    const only = (onlyList(d.run) ?? ["firestore", "storage"]).filter((o) => o === "firestore" || o.startsWith("firestore:") || o === "storage" || o.startsWith("storage:"));
    const dry = withIndexes(`cd ${q(cmdDir(d.run))} && firebase deploy --only ${only.join(",")} --project ${q(project)} --dry-run --non-interactive`);
    log(`🧪 rules dry run: ${dry}`);
    const r = await sh(dry, dir);
    if (r.code !== 0) return `\`${dry}\` fail (rules / indexes do not compile):\n${tail(r.out, 3000)}`;
  }
  return null;
}

/**
 * UAT on the new rules: publish the task's rules + indexes to the project's TEST database (`firebase.test.json`,
 * e.g. MultiSarv Core's `test` database behind core.multisarv.com/test/ and the preview link's /test/). The live
 * database is never touched here. Projects without a `firebase.test.json` are skipped. Returns what it did.
 */
export async function rulesToTestDb(p: Project, dir: string, files: string[], log: Log): Promise<string[]> {
  if (!files.some(isRulesFile)) return [];
  const done: string[] = [];
  for (const d of matchingDeploys(p, files)) {
    if (!publishesRules(d.run)) continue;
    const sub = cmdDir(d.run);
    const project = cmdProject(d.run);
    if (!project || !fs.existsSync(path.join(dir, sub, "firebase.test.json"))) continue;
    const cmd = `cd ${q(sub)} && firebase deploy --only firestore --config firebase.test.json --project ${q(project)} --non-interactive`;
    log(`🧪 ${cmd}`);
    await run(cmd, dir);
    done.push(cmd);
  }
  return done;
}

/**
 * Production Firestore rules (default database) of a Firebase project, as published now. null = could not read
 * (no permission / network) — callers then treat it as unknown, never as "same".
 */
async function liveFirestoreRules(project: string): Promise<string | null> {
  try {
    const { GoogleAuth } = await import("google-auth-library");
    const client = await new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] }).getClient();
    const base = "https://firebaserules.googleapis.com/v1";
    const rel = await client.request<{ rulesetName?: string }>({ url: `${base}/projects/${project}/releases/cloud.firestore` });
    if (!rel.data.rulesetName) return null;
    const set = await client.request<{ source?: { files?: { content?: string }[] } }>({ url: `${base}/${rel.data.rulesetName}` });
    const files = set.data.source?.files ?? [];
    return files.length === 1 ? (files[0].content ?? "") : null;
  } catch {
    return null;
  }
}

const norm = (s: string) => s.replace(/\r\n/g, "\n").replace(/[ \t]+$/gm, "").trim();

/**
 * "Drift": the Firestore rules in the production branch are NOT what is live — e.g. rules rolled back by hand in the
 * Firebase console (DEV-000167, 16 Dec 2026). Any later backend deploy from the branch would silently publish the
 * branch's rules again. `ref` = the production branch as it was BEFORE this deploy's merge (so the merge's own
 * rules change is not counted). Returns the affected rules files (empty = no drift, or unknown).
 */
export async function rulesDrift(p: Project, dir: string, ref: string, log: Log): Promise<{ project: string; file: string }[]> {
  const out: { project: string; file: string }[] = [];
  for (const d of p.deploy ?? []) {
    if (!publishesRules(d.run)) continue;
    const only = onlyList(d.run);
    if (only && !only.some((o) => o === "firestore" || o === "firestore:rules")) continue;
    const project = cmdProject(d.run);
    const sub = cmdDir(d.run);
    const show = async (rel: string) => {
      const r = await sh(`git show ${q(`${ref}:${path.posix.join(sub === "." ? "" : sub, rel)}`)}`, dir);
      return r.code === 0 ? r.out : null;
    };
    const cfgText = project ? await show("firebase.json") : null;
    if (!project || cfgText === null) continue;
    const cfg = JSON.parse(cfgText) as { firestore?: { rules?: string } | unknown[] };
    const rulesRel = !Array.isArray(cfg.firestore) ? cfg.firestore?.rules : undefined;
    if (!rulesRel) continue;
    const local = await show(rulesRel);
    if (local === null) continue;
    const live = await liveFirestoreRules(project);
    if (live === null) {
      log(`⚠ could not read live Firestore rules of ${project} — drift check skipped`);
      continue;
    }
    if (norm(live) !== norm(local)) out.push({ project, file: path.posix.join(sub, rulesRel) });
  }
  return out;
}

const RULE_TARGET = (o: string) => o === "firestore:rules" || o === "storage" || o.startsWith("storage:");

/**
 * Split a deploy command into what can go now (functions, indexes, hosting of other things) and the rules part that
 * must wait for the website. A command without `--only` deploys everything, so all of it waits.
 */
export function splitRules(cmd: string): { now: string | null; later: string | null } {
  if (!publishesRules(cmd)) return { now: cmd, later: null };
  const only = onlyList(cmd);
  if (!only) return { now: null, later: cmd };
  // `firestore` = rules + indexes: indexes now, rules later.
  const expanded = only.flatMap((o) => (o === "firestore" ? ["firestore:rules", "firestore:indexes"] : [o]));
  const later = expanded.filter(RULE_TARGET);
  const now = expanded.filter((o) => !RULE_TARGET(o));
  return { now: now.length ? withOnly(cmd, now) : null, later: later.length ? withOnly(cmd, later) : null };
}

/**
 * Firestore indexes of every rules-publishing deploy command — run by "Web live" before the website goes out, so a
 * new screen never meets "A Firestore index is needed". Adding indexes never breaks the live website.
 */
export function indexCommands(p: Project, dir: string): string[] {
  const out: string[] = [];
  for (const d of p.deploy ?? []) {
    if (!publishesRules(d.run)) continue;
    const only = onlyList(d.run);
    if (only && !only.some((o) => o === "firestore" || o.startsWith("firestore:"))) continue;
    const project = cmdProject(d.run);
    const cfgFile = path.join(dir, cmdDir(d.run), "firebase.json");
    if (!project || !fs.existsSync(cfgFile)) continue;
    const cfg = JSON.parse(fs.readFileSync(cfgFile, "utf8")) as { firestore?: { indexes?: string } | unknown[] };
    if (Array.isArray(cfg.firestore) || !cfg.firestore?.indexes) continue;
    out.push(`cd ${q(cmdDir(d.run))} && firebase deploy --only firestore:indexes --project ${q(project)} --non-interactive`);
  }
  return [...new Set(out)];
}

// ── Live check (deploy queue) ────────────────────────────────────────

/** Addresses opened after a deploy: `liveCheck` of the project, else the live website (when the project has one). */
export function liveUrls(p: Project): string[] {
  if (p.liveCheck?.length) return p.liveCheck;
  return p.web ? [`https://${p.web.site ?? p.web.firebaseProject}.web.app`] : [];
}

/**
 * Live check after a deploy: every live address must answer 2xx with a real page (not blank). A deploy needs a moment
 * to reach users, so each address gets 3 tries, 10 s apart. Returns the failure reason, or null when all is fine
 * (also when the project has nothing to open: then only the deploy commands themselves vouch for the deploy).
 */
export async function liveCheck(p: Project, log: Log, wait = 10_000): Promise<string | null> {
  for (const url of liveUrls(p)) {
    let why = "";
    for (let i = 0; i < 3; i++) {
      if (i) await new Promise((r) => setTimeout(r, wait));
      try {
        const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(20_000), headers: { "cache-control": "no-cache" } });
        const body = await res.text();
        why = !res.ok ? `${url} answered HTTP ${res.status}` : body.trim().length < 100 ? `${url} is blank (${body.trim().length} bytes)` : "";
      } catch (err) {
        why = `${url} did not answer (${err instanceof Error ? err.message : String(err)})`;
      }
      if (!why) break;
    }
    log(why ? `✘ live check: ${why}` : `✔ live check: ${url}`);
    if (why) return why;
  }
  return null;
}

/**
 * DEV-000206 (3): before anything is pushed or deployed, the live address must answer. A wrong `liveCheck` URL (Core once
 * pointed at noai-17bdc.web.app, which returns 404) failed every deploy only AFTER the push and rolled good code back.
 * Throws with the exact address and what to fix; the queue then stops before it touches production.
 */
export async function preflightLive(p: Project, log: Log): Promise<void> {
  const bad = await liveCheck(p, log, 3_000);
  if (bad) throw new Error(`Live URL check failed before deploying — nothing was pushed or deployed. ${bad}. Fix liveCheck of this project (ceo-runner/projects.json and Firestore ceoProjects/${p.id}) and deploy again.`);
}
