/** Sarvi's read-only git data (gitRead.ts), with a stand-in for GitHub. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { aboutGit, gitData, githubGet, namedRepos, type Get, type Repo } from "./gitRead.js";

const repos: Repo[] = [
  { id: "multisarv", name: "MultiSarv Core", github: "o/core", branch: "main" },
  { id: "website", name: "MultiSarv Website", github: "o/site", branch: "main", aliases: ["multisarv-website"] },
  { id: "garageguru", name: "Garage Guru", github: "o/GarageGuru", branch: "flutter-migration", aliases: ["garage-guru"] },
  { id: "realtysarv", name: "RealtySarv", github: "o/RealtySarv", branch: "main" },
];
const commit = (sha: string, message: string, name = "Owner") => ({ sha, commit: { message, author: { name, date: "2026-12-29T10:00:00Z" } } });
const fake =
  (read: string[]): Get =>
  async (path) => {
    read.push(path);
    const data = path.includes("/branches")
      ? [{ name: "main" }, { name: "claude/fix-login" }]
      : path.includes("/commits?")
        ? [commit("aaaaaaa1", "Add invoices\n\nCo-Authored-By: Claude <noreply@anthropic.com>"), commit("bbbbbbb2", "Manual fix")]
        : path.includes("/pulls?state=open")
          ? [{ number: 4, title: "Login fix", head: { ref: "claude/fix-login" }, base: { ref: "main" } }]
          : path.endsWith("/pulls/4")
            ? { mergeable: false }
            : path.includes("/compare/main...claude")
              ? { ahead_by: 1, behind_by: 2, files: [{ filename: "src/login.ts", status: "modified" }], commits: [commit("ccccccc3", "Fix login")] }
              : null;
    return data ? { ok: true, data } : { ok: false, why: "GitHub 403: stand-in" };
  };

test("git questions are recognised, others are not", () => {
  for (const t of ["what is the status of our git (Garage Guru)", "what did Claude Code do on RealtySarv", "any merge conflicts?", "रेपो मध्ये काय आहे", "show open PRs"]) assert.ok(aboutGit(t), t);
  for (const t of ["hi", "what is open today?", "add a search box on the projects page", "digital marketing"]) assert.ok(!aboutGit(t), t);
});

test("the project is read from its name, and a longer name wins", () => {
  const ids = (t: string) => namedRepos(t, repos).map((r) => r.id);
  assert.deepEqual(ids("status of our git (Garage Guru)"), ["garageguru"]);
  assert.deepEqual(ids("what did Claude Code do on RealtySarv"), ["realtysarv"]);
  assert.deepEqual(ids("git of MultiSarv Website"), ["website"]);
  assert.deepEqual(ids("git of MultiSarv Website and multisarv"), ["multisarv", "website"]);
  assert.deepEqual(ids("git status"), []);
});

test("one project in detail: commits, Claude mark, conflicts, branch changes, and what could not be read", async () => {
  const read: string[] = [];
  const text = await gitData(repos, ["what did Claude Code do on RealtySarv"], null, fake(read));
  assert.ok(read.every((p) => p.startsWith("o/RealtySarv/")));
  assert.match(text, /aaaaaaa \| .* \| Owner \| Add invoices \[Claude mark\]/);
  assert.match(text, /Manual fix$/m);
  assert.match(text, /#4 Login fix .* HAS MERGE CONFLICTS/);
  assert.match(text, /1 commits not in main, 2 behind\. Files: src\/login\.ts/);
  assert.match(text, /RECENT PUSHES: not available \(GitHub 403: stand-in\)/);
});

test("no project named: the selected one, else an overview of all", async () => {
  const read: string[] = [];
  await gitData(repos, ["git status"], "website", fake(read));
  assert.ok(read.every((p) => p.startsWith("o/site/")));
  const all = await gitData(repos, ["git status"], null, fake([]));
  for (const r of repos) assert.ok(all.includes(`REPO ${r.name}`));
  assert.match(all, /short overview/);
});

test("nothing is read for other talk, and failures or a missing repo are said", async () => {
  const read: string[] = [];
  assert.equal(await gitData(repos, ["hello"], null, fake(read)), "");
  assert.equal(read.length, 0);
  const down: Get = async () => ({ ok: false, why: "GitHub 404: stand-in" });
  assert.match(await gitData(repos, ["git of RealtySarv"], null, down), /RealtySarv \(realtysarv\): not available \(GitHub 404/);
  const bare = [{ id: "newapp", name: "New App", github: "", branch: "" }];
  assert.match(await gitData(bare, ["git status"], null, down), /no GitHub repo is recorded/);
});

test("the real reader only ever sends GET", () => {
  const real = githubGet.toString();
  assert.match(real, /method: "GET"/);
  assert.doesNotMatch(real, /POST|PUT|PATCH|DELETE/);
});
