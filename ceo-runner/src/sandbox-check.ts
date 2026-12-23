/**
 * DEV-000231: workflow step before the runner — can the agent's tools start inside the real sandbox? Exit 0 = yes.
 * Uses only Node built-ins (runs before `npm ci`).
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { agentEnv, isolated } from "./sandbox.ts";

process.env.CEO_SANDBOX = "1";
const dir = path.join(process.env.CEO_HOME || path.join(os.homedir(), ".ceo-runner"), "sandbox-check");
fs.mkdirSync(dir, { recursive: true });
const [bin, args] = isolated(dir, ["/bin/bash", "-c", "set -e; claude --version; node --version; npm --version; flutter --version; touch ok"]);
const r = spawnSync(bin, args, { cwd: dir, env: agentEnv(), stdio: "inherit" });
fs.rmSync(dir, { recursive: true, force: true });
process.exit(r.status ?? 1);
