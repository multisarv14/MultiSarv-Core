/**
 * Pratyek task cha vegla git worktree (`~/.ceo-runner/worktrees/<project>/<task>`), repo GitHub varun clone.
 * Branch `ceo/<task>` GitHub var rahte — pudhcha job ("ajun badal" / approve) navin machine var tithunach.
 * Merge worktree madhech hoto ani `HEAD:<branch>` push hoto (force kadhich nahi).
 * DEV-000256: every job on an existing branch first merges the latest production branch into it (`syncTaskBranch`).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { ensureRepo, fetchCopyFiles, type Project } from "./projects.ts";
import { q, run, sh, tail } from "./sh.ts";

export const HOME = process.env.CEO_HOME || path.join(os.homedir(), ".ceo-runner");

export const branchOf = (taskId: string) => `ceo/${taskId}`;
const base = (p: Project) => `${p.remotes[0]}/${p.branch}`;

/** Git baherchya files (Secret Manager) ani `link` madhle `node_modules` (`npm ci`, lock nasel tar `npm install`). */
async function setup(p: Project, dir: string, log: (l: string) => void) {
  await fetchCopyFiles(p, dir, log);
  for (const rel of (p.link ?? []).filter((r) => path.basename(r) === "node_modules")) {
    const pkg = path.dirname(rel);
    const ci = fs.existsSync(path.join(dir, pkg, "package-lock.json")) ? "ci" : "install";
    log(`$ npm ${ci} (${pkg})`);
    await run(`npm ${ci} --no-audit --no-fund --prefix ${q(pkg)}`, dir, undefined, { untrusted: true });
  }
  for (const cmd of p.setup ?? []) {
    log(`$ ${cmd}`);
    await run(cmd, dir, undefined, { untrusted: true });
  }
}

/**
 * Resolves the conflicts of the start-of-job merge in `dir`. `fromMain` = files already set to production's version
 * because they had no conflict markers (binary, or deleted by the ticket). null = resolved, else why it could not.
 */
export type ConflictResolver = (dir: string, files: string[], fromMain: string[]) => Promise<string | null>;

/**
 * Task cha worktree — nasel tar `<remote>/<branch>` varun navin `ceo/<task>` branch.
 * An existing branch gets the latest production merged in first (before `setup`, so `npm ci` sees the merged lock files).
 */
export async function taskWorktree(p: Project, taskId: string, log: (l: string) => void, resolve: ConflictResolver): Promise<string> {
  const dir = path.join(HOME, "worktrees", p.id, taskId);
  if (fs.existsSync(dir)) {
    await syncTaskBranch(p, dir, taskId, log, resolve);
    return dir;
  }
  await ensureRepo(p, log);
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  await run(`git fetch ${q(p.remotes[0])} ${q(p.branch)}`, p.root);
  // Pratyek job navin machine — adhichya job ne push keleli `ceo/<task>` branch asel tar tithun pudhe.
  const saved = (await sh(`git fetch ${q(p.remotes[0])} ${q(branchOf(taskId))}`, p.root)).code === 0;
  const from = saved ? `${p.remotes[0]}/${branchOf(taskId)}` : base(p);
  await run(`git worktree add -B ${q(branchOf(taskId))} ${q(dir)} ${q(from)}`, p.root);
  if (saved) await syncTaskBranch(p, dir, taskId, log, resolve);
  await setup(p, dir, log);
  return dir;
}

/**
 * DEV-000256: merge the latest production branch into the task branch (merge, not rebase: the push stays a
 * fast-forward). Conflicts that are not resolved abort the merge, so the branch stays as it was, and the job fails
 * (Hold) with the file names. A merge that brought something in is saved on GitHub at once.
 */
async function syncTaskBranch(p: Project, dir: string, taskId: string, log: (l: string) => void, resolve: ConflictResolver) {
  const before = await headSha(dir);
  log(`⤵ merge the latest ${p.branch} into ${branchOf(taskId)}`);
  const files = await mergeBase(p, dir);
  if (files.length) {
    log(`⚠ conflict: ${files.join(", ")}`);
    let why: string | null;
    try {
      why = await resolve(dir, files, await takeMainWhereUnmarked(dir, files));
      why ??= await finishMerge(p, dir, files);
    } catch (err) {
      await sh("git merge --abort", dir);
      throw err;
    }
    if (why) {
      await sh("git merge --abort", dir);
      throw new Error(`Sarvi could not merge the latest ${p.branch} into ${branchOf(taskId)}, so the branch was not changed.\nConflicted files:\n${files.map((f) => `• ${f}`).join("\n")}\nReason: ${why}`);
    }
  }
  if ((await headSha(dir)) !== before) await saveTaskBranch(p, dir, taskId, log).catch((e) => log(`⚠ merge push: ${e.message}`));
}

/** A conflict without markers would keep the ticket's side by itself: take production's version of those files. */
async function takeMainWhereUnmarked(dir: string, files: string[]): Promise<string[]> {
  const marked = await conflictMarkersLeft(dir, files);
  const taken: string[] = [];
  for (const file of files.filter((f) => !marked.includes(f))) {
    // `theirs` = production here. Fails when production deleted the file: that one is left to the resolver.
    if ((await sh(`git checkout --theirs -- ${q(file)}`, dir)).code === 0) taken.push(file);
  }
  return taken;
}

/** Commit the resolved merge. null = done, else why the resolution is not accepted. */
async function finishMerge(p: Project, dir: string, files: string[]): Promise<string | null> {
  const left = await conflictMarkersLeft(dir, files);
  if (left.length) return `conflict markers are still in ${left.join(", ")}.`;
  for (const file of files) {
    const onMain = (await sh(`git cat-file -e ${q(`${base(p)}:${file}`)}`, dir)).code === 0;
    if (onMain && !fs.existsSync(path.join(dir, file))) return `${file} is on ${p.branch} but was removed while resolving.`;
  }
  const done = await sh(`git add -A && ${SARVI_ENV} git commit --no-edit`, dir);
  return done.code === 0 ? null : `the merge could not be committed (${tail(done.out, 300).trim()}).`;
}

/**
 * Production (`<remote>/<branch>`) cha taja copy — APK / Web live nehmi merge zalelya
 * code varun, task cha juna worktree nahi.
 */
export async function releaseWorktree(p: Project, log: (l: string) => void): Promise<string> {
  const dir = path.join(HOME, "worktrees", p.id, "_release");
  await ensureRepo(p, log);
  await run(`git fetch ${q(p.remotes[0])} ${q(p.branch)}`, p.root);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(path.dirname(dir), { recursive: true });
    await run(`git worktree add --detach ${q(dir)} ${q(base(p))}`, p.root);
  } else {
    await run(`git checkout --detach -f ${q(base(p))} && git clean -fd`, dir);
  }
  await setup(p, dir, log);
  return dir;
}

/** Agent che badal commit — kahich badal nasel tar false. */
export async function commitAll(dir: string, message: string): Promise<boolean> {
  await run("git add -A", dir);
  const staged = await sh("git diff --cached --quiet", dir);
  if (staged.code === 0) return false;
  await run(`git -c user.name='Sarvi' -c user.email='293047400+multisarv14@users.noreply.github.com' commit -m ${q(message)}`, dir);
  return true;
}

/** Base pasun ya branch var kay badalla (`--stat`). */
export const diffStat = (p: Project, dir: string) => run(`git diff --stat ${q(base(p))}...HEAD`, dir);

/**
 * Production branch cha taja pull ghevun tyat task branch merge.
 * Conflict asel tar conflicted files parat (merge chalu thevto — agent sodvel).
 */
export async function mergeBase(p: Project, dir: string): Promise<string[]> {
  await run(`git fetch ${q(p.remotes[0])} ${q(p.branch)}`, dir);
  const r = await sh(`${SARVI_ENV} git merge --no-edit ${q(base(p))}`, dir);
  if (r.code === 0) return [];
  const files = (await run("git diff --name-only --diff-filter=U", dir)).split("\n").filter(Boolean);
  if (!files.length) throw new Error(`merge fail:\n${r.out.slice(-1500)}`);
  return files;
}

/**
 * Put ONE file back to production's version (or remove it if production has none).
 * `file` must be a path the task really changed — the raw string is never trusted.
 */
export async function discardPath(p: Project, dir: string, file: string): Promise<boolean> {
  if (!(await changedFiles(p, dir)).includes(file)) return false;
  const inBase = (await sh(`git cat-file -e ${q(`${base(p)}:${file}`)}`, dir)).code === 0;
  await run(inBase ? `git checkout ${q(base(p))} -- ${q(file)}` : `git rm -f -- ${q(file)}`, dir);
  return true;
}

/**
 * The ticket's own change, committed or not: compared with the merge base, so files added on production after the
 * branch started never show as deleted (DEV-000256).
 */
export const reviewDiff = async (p: Project, dir: string) => (await sh(`git diff --merge-base ${q(base(p))} -- . ':(exclude)**/package-lock.json'`, dir)).out;

/** Push adhi production var kay badalnar (deploy `when` sathi). */
export async function changedFiles(p: Project, dir: string): Promise<string[]> {
  return (await run(`git diff --name-only ${q(base(p))}...HEAD`, dir)).split("\n").filter(Boolean);
}

const SARVI_NAME = "Sarvi";
export const SARVI_EMAIL = "293047400+multisarv14@users.noreply.github.com";
/** Env, not `-c`: GIT_AUTHOR_EMAIL / GIT_COMMITTER_EMAIL would override `-c`. */
const SARVI_ENV = `GIT_AUTHOR_NAME='${SARVI_NAME}' GIT_AUTHOR_EMAIL='${SARVI_EMAIL}' GIT_COMMITTER_NAME='${SARVI_NAME}' GIT_COMMITTER_EMAIL='${SARVI_EMAIL}'`;

/**
 * GitHub (GH007) checks the LATEST commit of a pushed branch. A task with no commit of its own (study-only)
 * or a reused old branch can end on a commit with a private author email. If HEAD's author or committer is
 * not the Sarvi noreply address, add ONE empty commit (no files — repos are public). Env vars are set
 * explicitly because GIT_AUTHOR_EMAIL / GIT_COMMITTER_EMAIL would override -c flags.
 */
export async function ensureSarviHead(dir: string, taskId: string, log: (l: string) => void = () => {}) {
  const [a, c] = (await run("git log -1 --format='%ae%n%ce'", dir)).trim().split("\n");
  if (a === SARVI_EMAIL && c === SARVI_EMAIL) return;
  log(`✎ HEAD author ${a} / committer ${c} — empty Sarvi commit added (GH007)`);
  const env = `GIT_AUTHOR_NAME=${q(SARVI_NAME)} GIT_AUTHOR_EMAIL=${q(SARVI_EMAIL)} GIT_COMMITTER_NAME=${q(SARVI_NAME)} GIT_COMMITTER_EMAIL=${q(SARVI_EMAIL)}`;
  await run(`${env} git commit --allow-empty --author=${q(`${SARVI_NAME} <${SARVI_EMAIL}>`)} -m ${q(`Sarvi: ${taskId}`)}`, dir);
}

/** `abc1234 author=… committer=…` of the task worktree's HEAD, or null if there is no worktree (for error reports). */
export async function headAuthor(p: Project, taskId: string): Promise<string | null> {
  const dir = path.join(HOME, "worktrees", p.id, taskId);
  if (!fs.existsSync(dir)) return null;
  const r = await sh("git log -1 --format='%h author=%ae committer=%ce'", dir);
  return r.code === 0 ? r.out.trim() : null;
}

/** Push; if GitHub still says GH007, throw the exact error plus HEAD's author email (the task goes to Hold with it). */
const PUSH_NETWORK = /Failed to connect|Could not resolve host|Connection (timed out|reset|refused)|unable to access|early EOF|RPC failed|remote end hung up|The requested URL returned error: 5\d\d|Operation timed out/i;
/** Waits before push retries 2, 3, 4 (DEV-000206 10: a network error must not put the ticket on Hold). */
const PUSH_RETRY_MS = [5_000, 20_000, 60_000];

async function push(dir: string, cmd: string) {
  let r = await sh(cmd, dir);
  for (const wait of PUSH_RETRY_MS) {
    // Only a network failure is retried; GH007 and every other rejection stops at once.
    if (r.code === 0 || /GH007/.test(r.out) || !PUSH_NETWORK.test(r.out)) break;
    console.log(`🔁 push network error — retrying in ${wait / 1000} s: ${tail(r.out, 200).replace(/\s+/g, " ")}`);
    await new Promise((res) => setTimeout(res, wait));
    r = await sh(cmd, dir);
  }
  if (r.code === 0) return;
  if (!/GH007/.test(r.out)) throw new Error(`\`${cmd}\` fail (${r.code}):\n${tail(r.out, 1500)}`);
  const head = (await sh("git log -1 --format='%h author=%ae committer=%ce'", dir)).out.trim();
  throw new Error(`GH007 — GitHub rejected the push (private email).\nHEAD: ${head}\nError:\n${tail(r.out, 1500)}`);
}

/** Sagalya remotes var `HEAD:<branch>` — force kadhich nahi. */
export async function pushAll(p: Project, dir: string, taskId: string, log?: (l: string) => void) {
  // Nothing new to push when HEAD is already production — then GitHub checks nothing.
  const same = (await sh(`git merge-base --is-ancestor HEAD ${q(base(p))}`, dir)).code === 0;
  if (!same) await ensureSarviHead(dir, taskId, log);
  for (const remote of p.remotes) await push(dir, `git push ${q(remote)} HEAD:${q(p.branch)}`);
}

/** Task branch GitHub var — pudhcha job tithunach suru hoto. Production branch la hat nahi. */
export async function saveTaskBranch(p: Project, dir: string, taskId: string, log?: (l: string) => void) {
  await ensureSarviHead(dir, taskId, log);
  await push(dir, `git push ${q(p.remotes[0])} HEAD:refs/heads/${q(branchOf(taskId))}`);
}

/** Reject — worktree ani branch kadha. */
export async function dropTask(p: Project, taskId: string) {
  await ensureRepo(p, () => {});
  await sh(`git push ${q(p.remotes[0])} --delete ${q(branchOf(taskId))}`, p.root);
  const dir = path.join(HOME, "worktrees", p.id, taskId);
  if (fs.existsSync(dir)) await sh(`git worktree remove --force ${q(dir)}`, p.root);
  await sh(`git branch -D ${q(branchOf(taskId))}`, p.root);
}

/** Current HEAD (full sha) of a worktree. */
export const headSha = async (dir: string) => (await run("git rev-parse HEAD", dir)).trim();

/** Put the worktree back to a commit (used when one ticket of a batch is dropped). */
export const resetTo = (dir: string, sha: string) => run(`git reset --hard ${q(sha)} && git clean -fd`, dir);

/**
 * Batch deploy: merge the task branch `ceo/<task>` (from GitHub) into the worktree's HEAD with a merge commit.
 * Conflict → the merge is aborted (HEAD unchanged) and the conflicted files are returned. A missing branch is a
 * normal failure for that one task, not for the batch.
 */
export async function mergeTaskBranch(p: Project, dir: string, taskId: string): Promise<{ ok: true } | { ok: false; reason: string; files: string[] }> {
  const fetched = await sh(`git fetch ${q(p.remotes[0])} ${q(branchOf(taskId))}`, dir);
  if (fetched.code !== 0) return { ok: false, reason: `Branch ${branchOf(taskId)} was not found on GitHub (${tail(fetched.out, 300)})`, files: [] };
  const r = await sh(`git -c user.name='Sarvi' -c user.email=${q(SARVI_EMAIL)} merge --no-ff --no-edit -m ${q(`ceo: merge ${branchOf(taskId)}`)} FETCH_HEAD`, dir);
  if (r.code === 0) return { ok: true };
  const files = (await sh("git diff --name-only --diff-filter=U", dir)).out.split("\n").filter(Boolean);
  await sh("git merge --abort", dir);
  return { ok: false, reason: files.length ? "Merge conflict" : `Merge failed:\n${tail(r.out, 800)}`, files };
}

/**
 * Deploy queue: put the worktree on the LATEST production branch (fetched now), then rebase the task branch
 * `ceo/<task>` (from GitHub) on top of it. HEAD ends on the rebased tip = production + this ticket only, so the push is
 * a plain fast-forward.
 * Rebase conflict → the rebase is aborted and the same branch is MERGED with the latest production instead (same
 * result, one merge commit). Merges cleanly: `ok` (`merged: true`). Files still conflict: the merge is left OPEN
 * (`open: true`, HEAD = task tip) so Sarvi can resolve the files; the caller then commits, or calls `abandonMerge`.
 * A missing branch is a normal failure for that one ticket.
 */
export async function rebaseTaskBranch(
  p: Project,
  dir: string,
  taskId: string,
): Promise<{ ok: true; merged: boolean } | { ok: false; reason: string; files: string[]; open: boolean }> {
  await run(`git fetch ${q(p.remotes[0])} ${q(p.branch)}`, dir);
  await run(`git checkout --detach -f ${q(base(p))} && git clean -fd`, dir);
  const fetched = await sh(`git fetch ${q(p.remotes[0])} ${q(branchOf(taskId))}`, dir);
  if (fetched.code !== 0) return { ok: false, reason: `Branch ${branchOf(taskId)} was not found on GitHub (${tail(fetched.out, 300)})`, files: [], open: false };
  await run("git checkout --detach -f FETCH_HEAD", dir);
  const r = await sh(`git -c user.name='Sarvi' -c user.email=${q(SARVI_EMAIL)} rebase ${q(base(p))}`, dir);
  if (r.code === 0) return { ok: true, merged: false };
  await sh("git rebase --abort", dir);
  // Back on the task tip: merge production into it (conflicts are resolved once, not commit by commit).
  const m = await sh(`git -c user.name='Sarvi' -c user.email=${q(SARVI_EMAIL)} merge --no-edit ${q(base(p))}`, dir);
  if (m.code === 0) return { ok: true, merged: true };
  const files = (await sh("git diff --name-only --diff-filter=U", dir)).out.split("\n").filter(Boolean);
  if (!files.length) {
    await abandonMerge(p, dir);
    return { ok: false, reason: `Rebase failed:\n${tail(m.out, 800)}`, files: [], open: false };
  }
  return { ok: false, reason: "Merge conflict", files, open: true };
}

/** Drop an open merge and put the worktree back on production (nothing of the ticket is kept here). */
export async function abandonMerge(p: Project, dir: string) {
  await sh("git merge --abort", dir);
  await run(`git checkout --detach -f ${q(base(p))} && git clean -fd`, dir);
}

/** Conflict markers still left in `files` (empty = all resolved). */
export async function conflictMarkersLeft(dir: string, files: string[]): Promise<string[]> {
  if (!files.length) return [];
  const r = await sh(`git grep -l -e '^<<<<<<< ' -e '^>>>>>>> ' -- ${files.map(q).join(" ")}`, dir);
  return r.code === 0 ? r.out.split("\n").filter(Boolean) : [];
}

/**
 * Rollback after a bad deploy: one NEW commit on top of what is live that puts every file back to `from` (production
 * before this ticket), then push it. No force push, so history stays and the previous version is live again.
 */
export async function revertDeploy(p: Project, dir: string, from: string, pushed: string, taskId: string, log: (l: string) => void) {
  await run(`git fetch ${q(p.remotes[0])} ${q(p.branch)}`, dir);
  // Someone else pushed after this ticket: a file reset would throw their work away, so stop and let a human decide.
  if ((await run(`git rev-parse ${q(base(p))}`, dir)).trim() !== pushed) throw new Error(`${p.branch} moved after this deploy (another push), so an automatic rollback would drop it`);
  await run(`git checkout --detach -f ${q(base(p))} && git clean -fd`, dir);
  await run(`git read-tree -u --reset ${q(from)}`, dir);
  const env = `GIT_AUTHOR_NAME='Sarvi' GIT_AUTHOR_EMAIL=${q(SARVI_EMAIL)} GIT_COMMITTER_NAME='Sarvi' GIT_COMMITTER_EMAIL=${q(SARVI_EMAIL)}`;
  await run(`${env} git commit --allow-empty -m ${q(`ceo: rollback ${taskId} (live check failed)`)}`, dir);
  for (const remote of p.remotes) await run(`git push ${q(remote)} HEAD:${q(p.branch)}`, dir);
  log(`↩ ${p.branch} is back at the version before ${taskId}`);
}

/**
 * After a rollback the ticket's own commits are in production's history AND reverted. A later rebase would skip them
 * (same patches) and the revert would then delete the ticket's work. So the task branch is moved to
 * "production (with the revert) + one commit that re-applies the ticket", pushed to `ceo/<task>` only (force: it is
 * the ticket's own branch), and the old local worktree is dropped so the next run starts from it.
 * Call with HEAD = the rollback commit; `pushed` = the commit that went live and was reverted.
 */
export async function restoreTaskBranch(p: Project, dir: string, pushed: string, taskId: string, log: (l: string) => void) {
  await run(`git read-tree -u --reset ${q(pushed)}`, dir);
  const env = `GIT_AUTHOR_NAME='Sarvi' GIT_AUTHOR_EMAIL=${q(SARVI_EMAIL)} GIT_COMMITTER_NAME='Sarvi' GIT_COMMITTER_EMAIL=${q(SARVI_EMAIL)}`;
  await run(`${env} git commit --allow-empty -m ${q(`ceo: reapply ${taskId} after rollback`)}`, dir);
  await run(`git push --force ${q(p.remotes[0])} HEAD:refs/heads/${q(branchOf(taskId))}`, dir);
  const wt = path.join(HOME, "worktrees", p.id, taskId);
  if (fs.existsSync(wt)) await sh(`git worktree remove --force ${q(wt)}`, p.root);
  await sh(`git branch -D ${q(branchOf(taskId))}`, p.root);
  log(`↩ ${branchOf(taskId)} keeps the ticket's changes, ready for a fix`);
}

/** Files a merge commit brought in (compared with its first parent). */
export const mergedFiles = async (dir: string, sha: string) => (await run(`git diff --name-only ${q(`${sha}^1`)} ${q(sha)}`, dir)).split("\n").filter(Boolean);

/**
 * GH007 guard for a batch: every commit that would be pushed (not only HEAD) must use the Sarvi noreply address.
 * Returns the offending "author / committer" pairs (empty = fine).
 */
export async function privateEmails(p: Project, dir: string): Promise<string[]> {
  const out = (await run(`git log --format='%h %ae %ce' ${q(base(p))}..HEAD`, dir)).split("\n").filter(Boolean);
  return out.filter((l) => l.split(" ").slice(1).some((e) => e !== SARVI_EMAIL));
}
