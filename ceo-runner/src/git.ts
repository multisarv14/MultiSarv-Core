/**
 * Pratyek task cha vegla git worktree (`~/.ceo-runner/worktrees/<project>/<task>`), repo GitHub varun clone.
 * Branch `ceo/<task>` GitHub var rahte — pudhcha job ("ajun badal" / approve) navin machine var tithunach.
 * Merge worktree madhech hoto ani `HEAD:<branch>` push hoto (force kadhich nahi).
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
    await run(`npm ${ci} --no-audit --no-fund --prefix ${q(pkg)}`, dir);
  }
  for (const cmd of p.setup ?? []) {
    log(`$ ${cmd}`);
    await run(cmd, dir);
  }
}

/** Task cha worktree — nasel tar `<remote>/<branch>` varun navin `ceo/<task>` branch. */
export async function taskWorktree(p: Project, taskId: string, log: (l: string) => void): Promise<string> {
  const dir = path.join(HOME, "worktrees", p.id, taskId);
  if (fs.existsSync(dir)) return dir;
  await ensureRepo(p, log);
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  await run(`git fetch ${q(p.remotes[0])} ${q(p.branch)}`, p.root);
  // Pratyek job navin machine — adhichya job ne push keleli `ceo/<task>` branch asel tar tithun pudhe.
  const saved = (await sh(`git fetch ${q(p.remotes[0])} ${q(branchOf(taskId))}`, p.root)).code === 0;
  const from = saved ? `${p.remotes[0]}/${branchOf(taskId)}` : base(p);
  await run(`git worktree add -B ${q(branchOf(taskId))} ${q(dir)} ${q(from)}`, p.root);
  await setup(p, dir, log);
  return dir;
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
  const r = await sh(`git -c user.name='Sarvi' -c user.email='293047400+multisarv14@users.noreply.github.com' merge --no-edit ${q(base(p))}`, dir);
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

/** Push adhi production var kay badalnar (deploy `when` sathi). */
export async function changedFiles(p: Project, dir: string): Promise<string[]> {
  return (await run(`git diff --name-only ${q(base(p))}...HEAD`, dir)).split("\n").filter(Boolean);
}

const SARVI_NAME = "Sarvi";
export const SARVI_EMAIL = "293047400+multisarv14@users.noreply.github.com";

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
async function push(dir: string, cmd: string) {
  const r = await sh(cmd, dir);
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
 * a plain fast-forward. Conflict → the rebase is aborted, HEAD is back on production, and the conflicted files are
 * returned. A missing branch is a normal failure for that one ticket.
 */
export async function rebaseTaskBranch(p: Project, dir: string, taskId: string): Promise<{ ok: true } | { ok: false; reason: string; files: string[] }> {
  await run(`git fetch ${q(p.remotes[0])} ${q(p.branch)}`, dir);
  await run(`git checkout --detach -f ${q(base(p))} && git clean -fd`, dir);
  const fetched = await sh(`git fetch ${q(p.remotes[0])} ${q(branchOf(taskId))}`, dir);
  if (fetched.code !== 0) return { ok: false, reason: `Branch ${branchOf(taskId)} was not found on GitHub (${tail(fetched.out, 300)})`, files: [] };
  await run("git checkout --detach -f FETCH_HEAD", dir);
  const r = await sh(`git -c user.name='Sarvi' -c user.email=${q(SARVI_EMAIL)} rebase ${q(base(p))}`, dir);
  if (r.code === 0) return { ok: true };
  const files = (await sh("git diff --name-only --diff-filter=U", dir)).out.split("\n").filter(Boolean);
  await sh("git rebase --abort", dir);
  await run(`git checkout --detach -f ${q(base(p))} && git clean -fd`, dir);
  return { ok: false, reason: files.length ? "Rebase conflict" : `Rebase failed:\n${tail(r.out, 800)}`, files };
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
