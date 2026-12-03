/**
 * Git baherchi file (`copy`: .env, key.properties, keystore) cloud job sathi Secret Manager madhe.
 * Files Mac var `ceo-runner/.secrets/files/<GitHub repo naav>/<repo madhla path>` madhe theva (git madhe jat nahi):
 *
 *   npm run upload-file -- --all                       # sagalya projects chya sapadlelya sagalya files
 *   npm run upload-file -- garageguru keystore.properties
 *
 * File badalli ki punha chalva (navin version banto).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { loadProjects, putFileSecret } from "./projects.ts";

const FILES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.secrets/files");
const projects = await loadProjects();
const [projectId, rel] = process.argv.slice(2);
const jobs =
  projectId === "--all"
    ? projects.flatMap((p) => (p.copy ?? []).map((f) => [p, f] as const))
    : [[projects.find((p) => p.id === projectId), rel] as const];

let sent = 0;
for (const [p, file] of jobs) {
  if (!p || !file) {
    console.error(`Vapar: npm run upload-file -- <projectId> <file> | --all\nProjects: ${projects.map((x) => x.id).join(", ")}`);
    process.exit(1);
  }
  const src = path.join(FILES, p.github.split("/")[1], file);
  if (!fs.existsSync(src)) {
    console.warn(`– ${p.id}/${file}: ${path.relative(process.cwd(), src)} nahi, sodli`);
    continue;
  }
  const id = await putFileSecret(p.id, file, fs.readFileSync(src));
  console.log(`✔ ${p.id}/${file} → ${id}`);
  sent++;
}
console.log(`${sent} file(s) Secret Manager madhe.`);
process.exit(0);
