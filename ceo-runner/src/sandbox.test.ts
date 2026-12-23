/** DEV-000231: what the agent's process gets (`npm test`). The real `bwrap` run is checked by the workflow step. */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { agentEnv, bwrapArgs, sandboxMissing } from "./sandbox.ts";

test("without a sandbox no task runs, unless it was turned off on purpose", () => {
  assert.equal(sandboxMissing({}), true);
  assert.equal(sandboxMissing({ CEO_SANDBOX: "" }), true);
  assert.equal(sandboxMissing({ CEO_SANDBOX: "1" }), false);
  assert.equal(sandboxMissing({ CEO_SANDBOX: "0" }), false);
});

test("tokens and cloud key variables are not passed on", () => {
  const env = agentEnv({
    PATH: "/usr/bin",
    HOME: "/home/x",
    FLUTTER_ROOT: "/opt/flutter",
    CEO_GITHUB_TOKEN: "t",
    CEO_GH_TOKEN: "t",
    GH_TOKEN: "t",
    GITHUB_TOKEN: "t",
    GITHUB_ENV: "/e",
    ACTIONS_RUNTIME_TOKEN: "t",
    GOOGLE_APPLICATION_CREDENTIALS: "/k.json",
    GOOGLE_GHA_CREDS_PATH: "/k.json",
    CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE: "/k.json",
  });
  assert.deepEqual(Object.keys(env).filter((k) => !k.startsWith("GIT_")).sort(), ["FLUTTER_ROOT", "HOME", "PATH"]);
});

test("sandbox hides home, keeps the worktree, and git stays read-only", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sbx-"));
  const cwd = path.join(tmp, ".ceo-runner", "worktrees", "p", "t");
  const common = path.join(tmp, ".ceo-runner", "repos", "p", ".git");
  fs.mkdirSync(cwd, { recursive: true });
  fs.writeFileSync(path.join(cwd, ".git"), `gitdir: ${path.join(common, "worktrees", "t")}\n`);
  const args = bwrapArgs(cwd, ["claude", "-p"], { HOME: tmp }, (p) => p === tmp || p === path.join(cwd, ".git")).join(" ");
  assert.ok(args.includes(`--tmpfs ${tmp}`));
  assert.ok(args.indexOf(`--tmpfs ${tmp}`) < args.indexOf(`--bind ${cwd} ${cwd}`));
  assert.ok(args.includes(`--ro-bind ${common} ${common}`));
  assert.ok(args.endsWith(`--chdir ${cwd} -- claude -p`));
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("a folder outside the runner's projects is read-only", () => {
  const args = bwrapArgs("/srv/runner", ["claude"], { HOME: "/home/x" }, () => false).join(" ");
  assert.ok(args.includes("--ro-bind /srv/runner /srv/runner"));
});
