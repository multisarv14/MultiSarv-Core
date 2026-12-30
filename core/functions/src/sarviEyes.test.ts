/** DEV-000265: who gets Sarvi's eyes, which repos are copied and how, and what a copy keeps (`npm test`). No database or network. */
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { MASTER_EMAIL } from "./masterCheck.js";
import { CORE_DATA, EXCLUDED, eyesFor, gitEnv, logLine, pruneTree, repoTargets, SETTINGS_DOCS } from "./sarviEyes.js";
import type { AdminDoc } from "./shared.js";

const user = (over: Partial<AdminDoc> = {}): AdminDoc => ({ name: "U", email: "u@multisarv.com", role: "admin", active: true, projects: {}, ...over });
const master = user({ role: "master", email: MASTER_EMAIL, name: "Ramshree" });

test("only Master gets eyes, and only where nobody else reads the answer", () => {
  // Master's own talk (server only).
  assert.equal(eyesFor(master), true);
  // A task chat: only one kept for Master (firestore.rules: its events are Master's only).
  assert.equal(eyesFor(master, { masterChat: true }), true);
  assert.equal(eyesFor(master, { masterChat: false }), false);
  assert.equal(eyesFor(master, {}), false);
  // Nobody else: a super admin with Sarvi access, a disabled Master, a "master" role on another email.
  for (const other of [user({ role: "superAdmin", sarviAccess: true }), user({ sarviAccess: true }), { ...master, active: false }, user({ role: "master" }), null, undefined]) {
    assert.equal(eyesFor(other), false);
    assert.equal(eyesFor(other, { masterChat: true }), false);
  }
});

test("core-data leaves out every collection that holds secrets or private messages", () => {
  const included = new Set([...CORE_DATA.map((s) => s.collection), ...SETTINGS_DOCS]);
  for (const bad of ["ceoSettings/claude", "ceoSettings/github", "projectKeys", "settings/callServers", "reg_webhooks", "chats", "calls", "ceoDiscuss", "sarviChatPending", "sarviChatRuns", "activityQueue", "test_outbox", "driveItems", "corp_history", "fin_entries", "garages", "customers"]) {
    assert.ok(!included.has(bad), bad);
  }
  assert.ok(Object.keys(EXCLUDED).some((k) => k.includes("projectKeys")));
  for (const s of CORE_DATA) assert.ok(s.limit > 0 && s.limit <= 300, s.collection);
});

test("repos: production branches of Sarvi's projects, Core always; odd names are never passed to git", () => {
  const list = repoTargets([
    { id: "garageguru", github: "multisarv14/GarageGuru", branch: "flutter-migration" },
    { id: "bad-branch", github: "multisarv14/X", branch: "--upload-pack=evil" },
    { id: "bad-repo", github: "https://evil.example/x", branch: "main" },
    { id: "dots", github: "multisarv14/Y", branch: "a/../b" },
    { id: "../up", github: "multisarv14/Z", branch: "main" },
    { id: "nogit", branch: "main" },
  ]);
  assert.deepEqual(list.map((r) => r.id), ["multisarv", "garageguru"]);
  assert.deepEqual(list[0], { id: "multisarv", github: "multisarv14/MultiSarv-Core", branch: "main" });
  // Core listed already: not twice.
  assert.equal(repoTargets([{ id: "multisarv", github: "multisarv14/MultiSarv-Core", branch: "main" }]).length, 1);
});

test("git gets the token only as a github.com header in its environment, never in a URL or argument", () => {
  const token = "ghp_TESTTOKEN0123456789abcdef";
  const env = gitEnv(token, "/tmp/h");
  assert.equal(env.GIT_CONFIG_KEY_0, "http.https://github.com/.extraHeader");
  assert.equal(env.GIT_CONFIG_VALUE_0, `Authorization: Basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`);
  assert.equal(env.GIT_TERMINAL_PROMPT, "0");
  assert.equal(env.GIT_CONFIG_NOSYSTEM, "1");
  // Nothing else of the function's environment.
  assert.deepEqual(Object.keys(env).sort(), ["GIT_ASKPASS", "GIT_CONFIG_COUNT", "GIT_CONFIG_GLOBAL", "GIT_CONFIG_KEY_0", "GIT_CONFIG_NOSYSTEM", "GIT_CONFIG_VALUE_0", "GIT_TERMINAL_PROMPT", "HOME", "PATH"]);
});

test("a copied repo keeps no symlink and no big file", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "sarvi-prune-"));
  try {
    await mkdir(path.join(dir, "src"), { recursive: true });
    await writeFile(path.join(dir, "src", "a.ts"), "export const a = 1;\n");
    await writeFile(path.join(dir, "big.png"), Buffer.alloc(2_000_000));
    await symlink("/proc/self/environ", path.join(dir, "env"));
    await symlink("/etc", path.join(dir, "src", "etc"));
    await writeFile(path.join(dir, ".git"), "gitdir: /tmp/elsewhere\n");
    assert.deepEqual(await pruneTree(dir), { links: 2, big: 1 });
    assert.deepEqual((await readdir(dir)).sort(), [".git", "src"]);
    assert.deepEqual(await readdir(path.join(dir, "src")), ["a.ts"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a log line is short and carries no credential", () => {
  const row = logLine({ timestamp: "2026-12-30T10:00:00Z", severity: "ERROR", resource: { type: "cloud_run_revision", labels: { service_name: "ceodiscuss" } }, jsonPayload: { message: "sarvi discuss failed", error: `bad key sk-ant-oat01-SECRET ${"x".repeat(2000)}` } });
  assert.equal(row.function, "ceodiscuss");
  assert.equal(row.severity, "ERROR");
  assert.match(String(row.at), /15:30 IST/);
  assert.ok(!row.message.includes("SECRET") && row.message.length <= 601, row.message);
});
