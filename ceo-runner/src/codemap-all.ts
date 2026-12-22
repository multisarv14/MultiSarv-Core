/** DEV-000172: build the code map of every project in the runner config (`npm run codemap`). Maps are also refreshed after each merge. */
import { refreshCodeMap } from "./codemap.ts";
import { releaseWorktree } from "./git.ts";
import { loadProjects } from "./projects.ts";

const only = process.argv[2];
for (const p of await loadProjects()) {
  if (only && p.id !== only) continue;
  console.log(`▶ ${p.id}`);
  try {
    const dir = await releaseWorktree(p, console.log);
    await refreshCodeMap(p, dir, console.log);
  } catch (e) {
    console.error(`✘ ${p.id}: ${e instanceof Error ? e.message : String(e)}`);
  }
}
process.exit(0);
