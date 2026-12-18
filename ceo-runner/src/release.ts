/**
 * Preview, deploy, APK, web live — sagle commands `projects.json` madhun.
 *  - Web preview: Firebase Hosting preview channel (7 divas, phone var ughadto; live la hat nahi).
 *  - Mobile preview: release APK (arm64) → core Storage → download link.
 */
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { bucket, BUCKET, db } from "./firebase.ts";
import type { Project } from "./projects.ts";
import { q, run, sh, tail } from "./sh.ts";

type Log = (line: string) => void;

/** Checks (typecheck / analyze) — pahila fail zalela output parat, sagle pass tar null. */
export async function runChecks(p: Project, dir: string, log: Log): Promise<string | null> {
  for (const cmd of p.checks ?? []) {
    log(`✔︎ ${cmd}`);
    const r = await sh(cmd, dir);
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

/** Preview channel name of a task (Firebase Hosting allows 50 channels per site). */
export const channelOf = (taskId: string) => `ceo-${taskId.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10)}`;

/** With this many `ceo-` channels, delete finished ones before a new preview, down to PRUNE_TO. */
const PRUNE_AT = 40;
const PRUNE_TO = 35;

const siteArg = (p: Project) => (p.web?.site ? ` --site ${q(p.web.site)}` : "");

async function listCeoChannels(p: Project, dir: string): Promise<{ name: string; created: number }[]> {
  const out = await withHosting(p, dir, () => run(`firebase hosting:channel:list --project ${q(p.web!.firebaseProject)}${siteArg(p)} --json`, dir));
  const json = JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1));
  const list: { name?: string; createTime?: string }[] = json?.result?.channels ?? [];
  return list.map((c) => ({ name: (c.name ?? "").split("/").pop() ?? "", created: Date.parse(c.createTime ?? "") || 0 })).filter((c) => c.name.startsWith("ceo-"));
}

/**
 * DEV-000183: a task's preview channel may go only when its work is Live or discarded. Anything else (preview,
 * approved, changes asked, working, failed) is kept — it may still be in UAT, Review or In Process.
 */
async function finishedChannels(): Promise<Set<string>> {
  const snap = await db.collection("ceoTasks").select("status", "webPending").get();
  const done = new Set<string>();
  for (const d of snap.docs) {
    const status = d.get("status");
    if (status === "rejected" || (status === "deployed" && d.get("webPending") !== true)) done.add(channelOf(d.id));
  }
  return done;
}

async function deleteChannel(p: Project, dir: string, channel: string) {
  await withHosting(p, dir, () => run(`firebase hosting:channel:delete ${q(channel)} --project ${q(p.web!.firebaseProject)}${siteArg(p)} --force`, dir));
}

/** Before a new preview: with 40+ `ceo-` channels, delete the oldest finished ones until 35 are left. Best effort. */
async function pruneChannels(p: Project, dir: string, log: Log) {
  try {
    const all = await listCeoChannels(p, dir);
    if (all.length < PRUNE_AT) return;
    const finished = await finishedChannels();
    const old = all.filter((c) => finished.has(c.name)).sort((a, b) => a.created - b.created);
    let left = all.length;
    for (const c of old) {
      if (left <= PRUNE_TO) break;
      await deleteChannel(p, dir, c.name);
      left--;
      log(`🧹 deleted old preview channel ${c.name}`);
    }
    if (left > PRUNE_TO) log(`⚠ ${left} preview channels left; the rest belong to tickets still in progress`);
  } catch (e) {
    log(`⚠ preview channel cleanup skipped: ${(e as Error).message.slice(0, 300)}`);
  }
}

/** A task went Live or was discarded: delete its own preview channel. Best effort; a missing channel is fine. */
export async function deletePreview(p: Project, dir: string, taskId: string, log: Log) {
  if (!p.web) return;
  try {
    await deleteChannel(p, dir, channelOf(taskId));
    log(`🧹 deleted preview channel ${channelOf(taskId)}`);
  } catch (e) {
    if (!/not found|404|does not exist/i.test((e as Error).message)) log(`⚠ preview channel delete failed: ${(e as Error).message.slice(0, 300)}`);
  }
}

export async function webPreview(p: Project, dir: string, taskId: string, log: Log): Promise<string> {
  const web = p.web!;
  const channel = channelOf(taskId);
  await pruneChannels(p, dir, log);
  log(`🌐 preview channel ${channel}`);
  const only = web.only ? ` --only ${q(web.only)}` : "";
  // PROD_REF=HEAD: `scripts/build-hosting.sh` otherwise builds the site root from origin/main, so a preview
  // would show the OLD app at `/` and the task's change only under `/test/`. Other projects ignore the variable.
  const out = await withHosting(p, dir, () => run(`PROD_REF=HEAD firebase hosting:channel:deploy ${q(channel)} --project ${q(web.firebaseProject)} --expires 7d --json${only}`, dir)).catch((e: Error) => {
    if (/429|quota|too many channels|RESOURCE_EXHAUSTED/i.test(e.message)) {
      throw new Error(`Preview quota is full: Firebase Hosting allows only 50 preview channels per site (${web.site ?? web.firebaseProject}) and none could be freed automatically. Delete old preview channels, then send the ticket again.`);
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
  log("🚀 hosting deploy");
  await withHosting(p, dir, () => run(`firebase deploy --only ${q(web.only ? `hosting:${web.only}` : "hosting")} --project ${q(web.firebaseProject)}`, dir));
}

/**
 * Release APK build karun core Storage var. `preview` = fakt arm64 (lahan, lavkar);
 * production = sagle ABIs (universal).
 */
export async function buildApk(p: Project, dir: string, taskId: string, kind: "preview" | "release", log: Log): Promise<string> {
  const appDir = path.join(dir, p.mobile!.dir);
  const abi = kind === "preview" ? " --target-platform android-arm64" : "";
  log(`📦 flutter build apk --release${abi}`);
  // GitHub runners share IPs: Maven Central / Gradle Plugin Portal sometimes answer 429 (Too Many Requests) and
  // Gradle gives up at once. Network errors get two more tries after a pause; other build errors fail right away.
  for (let attempt = 1; ; attempt++) {
    try {
      await run(`flutter build apk --release${abi}`, appDir);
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
export async function deployBackend(p: Project, dir: string, files: string[], log: Log, holdRules = false): Promise<{ ran: string[]; held: string[] }> {
  const ran: string[] = [];
  const held: string[] = [];
  for (const d of matchingDeploys(p, files)) {
    const cmd = withIndexes(d.run);
    const { now, later } = holdRules ? splitRules(cmd) : { now: cmd, later: null };
    if (later) {
      log(`⏸ held until Web live: ${later}`);
      held.push(later);
    }
    if (!now) continue;
    log(`🚀 ${now}`);
    await run(now, dir);
    ran.push(now);
  }
  return { ran, held };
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
