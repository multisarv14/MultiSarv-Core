/**
 * Git baherchi file (`projects.json` → `copy`: .env.local, key.properties, keystore) cloud job sathi
 * Secret Manager madhe. Mac var, mool checkout madhun:
 *
 *   npm run upload-file -- garageguru keystore.properties
 *   npm run upload-file -- --all            # sagalya projects chya sagalya `copy` files
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GoogleAuth } from "google-auth-library";

import { PROJECT_ID } from "./firebase.ts";
import { fileSecret, type ProjectConfig } from "./projects.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const list = JSON.parse(fs.readFileSync(path.resolve(HERE, "../projects.json"), "utf8")) as ProjectConfig[];
const [projectId, rel] = process.argv.slice(2);
const jobs = projectId === "--all" ? list.flatMap((p) => (p.copy ?? []).map((f) => [p, f] as const)) : [[list.find((p) => p.id === projectId), rel] as const];

const client = await new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] }).getClient();
const api = `https://secretmanager.googleapis.com/v1/projects/${PROJECT_ID}/secrets`;

for (const [p, file] of jobs) {
  if (!p || !file) {
    console.error("Vapar: npm run upload-file -- <projectId> <file> | --all");
    process.exit(1);
  }
  const src = path.resolve(HERE, "../..", p.repo, file);
  if (!fs.existsSync(src)) {
    console.warn(`– ${p.id}/${file}: ya Mac var nahi, sodli`);
    continue;
  }
  const id = fileSecret(p.id, file);
  await client.request({ url: `${api}?secretId=${id}`, method: "POST", data: { replication: { automatic: {} }, labels: { owner: "ceo-agent" } }, validateStatus: (s) => s < 300 || s === 409 });
  await client.request({ url: `${api}/${id}:addVersion`, method: "POST", data: { payload: { data: fs.readFileSync(src).toString("base64") } } });
  console.log(`✔ ${p.id}/${file} → ${id}`);
}
process.exit(0);
