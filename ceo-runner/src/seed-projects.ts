/**
 * `npm run seed-projects` — `projects.json` madhle projects Firestore `ceoProjects` madhe (panel ani cloud job
 * tithunach vachtat). Asleli entry tyach id ne badalte; panel madhun jodlele dusre projects tasech rahtat.
 */
import { readSeed, saveProject } from "./projects.ts";

for (const c of readSeed()) {
  await saveProject(c);
  console.log(`✔ ${c.id} — ${c.github} (${c.branch})`);
}
process.exit(0);
