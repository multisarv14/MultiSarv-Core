/** DEV-000256: the start-of-job merge of production into the task branch, on real throw-away repos (`npm test`). */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";

import type { Project } from "./projects.ts";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ceo-git-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
process.env.CEO_HOME = path.join(tmp, "home");
// The modules under test load the Admin SDK, which needs a credential path to import. It is never read: no call is made.
process.env.GOOGLE_APPLICATION_CREDENTIALS = "/nonexistent";
const { branchOf, changedFiles, rebaseTaskBranch, reviewDiff, taskWorktree } = await import("./git.ts");

const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd, encoding: "utf8" }).trim();
const quiet = () => {};
const never = async () => assert.fail("the resolver must not run without a conflict");

/** A bare "GitHub" where `ceo/t1` changed `app.txt` + `logo.bin`, and production moved on afterwards. */
function setupRepos(name: string, mainChanges: Record<string, string>) {
  const origin = path.join(tmp, name, "origin.git");
  const seed = path.join(tmp, name, "seed");
  const root = path.join(tmp, name, "root");
  fs.mkdirSync(seed, { recursive: true });
  const commit = (files: Record<string, string>) => {
    for (const [file, text] of Object.entries(files)) fs.writeFileSync(path.join(seed, file), text);
    git(seed, "add", "-A");
    git(seed, "commit", "-qm", Object.keys(files).join(" "));
  };
  git(seed, "init", "-q", "-b", "main");
  commit({ "app.txt": "start\n", "logo.bin": "\0start" });
  git(seed, "checkout", "-qb", branchOf("t1"));
  commit({ "app.txt": "ticket\n", "logo.bin": "\0ticket" });
  git(seed, "checkout", "-q", "main");
  commit(mainChanges);
  git(tmp, "clone", "-q", "--bare", seed, origin);
  git(tmp, "clone", "-q", origin, root);
  const p = { id: name, branch: "main", remotes: ["origin"], root } as Project;
  const remote = (ref: string) => git(origin, "rev-parse", ref);
  /** Production moves on again. */
  const moveMain = (files: Record<string, string>) => {
    commit(files);
    git(seed, "push", "-q", origin, "main");
  };
  return { p, origin, remote, moveMain, ticketTip: remote(branchOf("t1")) };
}

const read = (dir: string, file: string) => fs.readFileSync(path.join(dir, file), "utf8");
/** `a` is part of the history of `b` (throws if not). */
const contains = (repo: string, b: string, a: string) => git(repo, "merge-base", "--is-ancestor", a, b);

test("clean case: production is merged in and saved; its new files never show as deleted", async () => {
  const r = setupRepos("clean", { "new-on-main.txt": "main\n" });
  const dir = await taskWorktree(r.p, "t1", quiet, never);
  assert.equal(read(dir, "new-on-main.txt"), "main\n");
  assert.equal(read(dir, "app.txt"), "ticket\n");
  const saved = r.remote(branchOf("t1"));
  assert.equal(saved, git(dir, "rev-parse", "HEAD"));
  contains(r.origin, saved, r.ticketTip); // a fast-forward: no force was needed
  contains(r.origin, saved, r.remote("main"));
  assert.deepEqual(await changedFiles(r.p, dir), ["app.txt", "logo.bin"]);
  assert.doesNotMatch(await reviewDiff(r.p, dir), /new-on-main/);
});

test("the review diff uses the merge base, also when production moves during the job", async () => {
  const r = setupRepos("moved", { "one.txt": "1\n" });
  const dir = await taskWorktree(r.p, "t1", quiet, never);
  r.moveMain({ "later.txt": "later\n" });
  git(dir, "fetch", "-q", "origin", "main");
  fs.writeFileSync(path.join(dir, "app.txt"), "not committed yet\n");
  const diff = await reviewDiff(r.p, dir);
  assert.match(diff, /\+not committed yet/);
  assert.doesNotMatch(diff, /later\.txt|deleted file/);
});

test("a worktree that is already there gets the latest production too", async () => {
  const r = setupRepos("again", { "one.txt": "1\n" });
  const dir = await taskWorktree(r.p, "t1", quiet, never);
  r.moveMain({ "two.txt": "2\n" });
  await taskWorktree(r.p, "t1", quiet, never);
  assert.equal(read(dir, "two.txt"), "2\n");
});

test("conflict case: resolved, committed and saved; a binary file takes the production version", async () => {
  const r = setupRepos("conflict", { "app.txt": "main\n", "logo.bin": "\0main" });
  const dir = await taskWorktree(r.p, "t1", quiet, async (d, files, fromMain) => {
    assert.deepEqual(files, ["app.txt", "logo.bin"]);
    assert.deepEqual(fromMain, ["logo.bin"]);
    assert.match(read(d, "app.txt"), /^<<<<<<< /m);
    fs.writeFileSync(path.join(d, "app.txt"), "main\nticket\n");
    return null;
  });
  assert.equal(read(dir, "app.txt"), "main\nticket\n");
  assert.equal(read(dir, "logo.bin"), "\0main");
  const saved = r.remote(branchOf("t1"));
  contains(r.origin, saved, r.ticketTip);
  contains(r.origin, saved, r.remote("main"));

  // The deploy queue (unchanged) still ends with the resolved text.
  const release = path.join(tmp, "conflict", "release");
  git(r.p.root, "worktree", "add", "-q", "--detach", release, "origin/main");
  assert.equal((await rebaseTaskBranch(r.p, release, "t1")).ok, true);
  assert.equal(read(release, "app.txt"), "main\nticket\n");
});

test("conflict case: not resolved → the job fails with the file names and the branch is unchanged", async () => {
  const cases: [string, (dir: string) => Promise<string | null>, RegExp][] = [
    ["gave-up", async () => "both sides contradict", /Conflicted files:\n• app\.txt\nReason: both sides contradict/],
    ["markers", async () => null, /conflict markers are still in app\.txt/],
    ["removed", async (d) => (fs.rmSync(path.join(d, "app.txt")), null), /was removed while resolving/],
    // A Claude limit or Stop is thrown through, after the merge is aborted.
    ["limit", async () => Promise.reject(new Error("limit")), /^Error: limit$/],
  ];
  for (const [name, resolve, message] of cases) {
    const r = setupRepos(name, { "app.txt": "main\n" });
    await assert.rejects(taskWorktree(r.p, "t1", quiet, resolve), message, name);
    const dir = path.join(process.env.CEO_HOME!, "worktrees", name, "t1");
    assert.equal(git(dir, "rev-parse", "HEAD"), r.ticketTip, name);
    assert.equal(git(dir, "status", "--porcelain"), "", name);
    assert.equal(r.remote(branchOf("t1")), r.ticketTip, name);
  }
});
