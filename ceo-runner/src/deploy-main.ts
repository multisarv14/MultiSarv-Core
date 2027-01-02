/**
 * "Deploy Core" button (.github/workflows/deploy-core.yml): puts MultiSarv Core's `main` live without a Sarvi task.
 * Used when Claude (not Sarvi) wrote the change. Same steps and order as a Sarvi release, from a fresh copy of main:
 *   1. checks (typecheck, functions build, flutter analyze)
 *   2. backend: functions that changed since DEPLOY_FROM (all when not given), Firestore rules + indexes, storage rules
 *   3. web: hosting, then the live page is opened and checked
 *   4. APK: production build, uploaded; the download link is printed
 *   "test" alone: only the Test mode functions (`firebase.test.json`) get main's code; backend does this by itself.
 *   "preview": the web app on a Firebase Hosting preview channel (its /test/ path uses the test database).
 * Run from another branch (DEPLOY_REF, the branch the button ran on): only "preview" and "test" are allowed, so a
 * change can be tried on test data before it is merged; live parts always come from main.
 * DEPLOY_PARTS picks the parts (default "backend,web,apk"). A failed step stops the rest.
 * No live check rollback: to go back, revert the commit on main and run this again (DEPLOY_FROM = the bad commit).
 */
import { releaseWorktree } from "./git.ts";
import { loadProjects, requireEnvFiles } from "./projects.ts";
import { buildApk, deployBackend, functionsToTest, liveCheck, runChecks, webLive, webPreview } from "./release.ts";
import { q, run } from "./sh.ts";

const log = (l: string) => console.log(l);
const parts = new Set((process.env.DEPLOY_PARTS || "backend,web,apk").split(",").map((s) => s.trim()).filter(Boolean));
const from = process.env.DEPLOY_FROM?.trim() || undefined;
const projectId = process.env.DEPLOY_PROJECT?.trim() || "multisarv";

const p = (await loadProjects()).find((x) => x.id === projectId);
if (!p) throw new Error(`Project ${projectId} not found`);

const ref = process.env.DEPLOY_REF?.trim() || "";
const offMain = !!ref && ref !== p.branch;
if (offMain && [...parts].some((x) => x !== "preview" && x !== "test")) {
  throw new Error(`From branch ${ref} only "preview" and "test" can run (live parts come from ${p.branch}). Nothing deployed.`);
}

const dir = await releaseWorktree(p, log);
if (offMain) {
  await run(`git fetch ${q(p.remotes[0])} ${q(ref)} && git checkout --detach -f FETCH_HEAD && git clean -fd`, dir);
}
const head = (await run("git rev-parse HEAD", dir)).trim();
log(`📌 ${p.name} ${p.branch} @ ${head}${from ? ` (backend changes since ${from})` : ""} · parts: ${[...parts].join(", ")}`);

await requireEnvFiles(p, dir, log);
const failed = await runChecks(p, dir, log);
if (failed) throw new Error(`Checks failed, nothing deployed:\n${failed}`);

if (parts.has("backend")) {
  // Every changed file since `from` (or every file under a deploy folder) decides which deploy commands run.
  const files = from ? (await run(`git diff --name-only ${from}..HEAD`, dir)).split("\n").filter(Boolean) : (p.deploy ?? []).map((d) => `${d.when}x`);
  const { ran } = await deployBackend(p, dir, files, log, false, from);
  log(ran.length ? `✔ backend: ${ran.length} command(s)` : "– backend: nothing to deploy");
} else if (parts.has("test")) {
  // Test mode functions only (live untouched): same code as main, e.g. after a release made before this step existed.
  await functionsToTest(dir, (p.deploy ?? []).map((d) => d.run), log);
}

if (parts.has("preview") && p.web) {
  const url = await webPreview(p, dir, `pr-${(ref || p.branch).replace(/[^a-z0-9-]/gi, "-").slice(0, 30)}`, log);
  log(`🔎 preview: ${url} (test data: ${url.replace(/\/$/, "")}/test/)`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const { appendFileSync } = await import("node:fs");
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Preview @ ${head.slice(0, 7)}\n\n${url}\n`);
  }
}

if (parts.has("web") && p.web) {
  await webLive(p, dir, log);
  const bad = await liveCheck(p, log);
  if (bad) throw new Error(`Web is deployed but the live check failed: ${bad}`);
}

if (parts.has("apk") && p.mobile) {
  const url = await buildApk(p, dir, `deploy-${head.slice(0, 7)}`, "release", log);
  log(`📦 APK: ${url}`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const { appendFileSync } = await import("node:fs");
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${p.name} @ ${head.slice(0, 7)}\n\n[Download the production APK](${url})\n`);
  }
}

log(`✔ done: ${p.name} @ ${head}`);
process.exit(0);
