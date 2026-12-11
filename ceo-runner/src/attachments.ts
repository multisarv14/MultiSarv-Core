/**
 * CEO ne command sobat jodleli files (panel → Storage `ceo/{uid}/{batch}/{naav}`). Task chya worktree
 * madhe `.ceo-attachments/` khali utaravto — git madhe jat nahit (`.git/info/exclude`) — ani agent la
 * tyanchi yadi deto. Agent la project madhe havi asel (logo, screenshot) tar to swatah copy karto.
 */
import fs from "node:fs/promises";
import path from "node:path";

import { bucket } from "./firebase.ts";
import { sh } from "./sh.ts";

export interface CeoFile {
  path: string;
  name: string;
  type: string;
  size: number;
}

export const ATTACH_DIR = ".ceo-attachments";

/** Files utaravun agent sathi prompt cha bhag; files nastil tar "". */
export async function attachFiles(dir: string, files: CeoFile[] | undefined, log: (line: string) => void): Promise<string> {
  if (!files?.length) return "";
  const out = path.join(dir, ATTACH_DIR);
  await fs.mkdir(out, { recursive: true });
  // Kadhich commit nako.
  const gitDir = (await sh("git rev-parse --git-path info/exclude", dir)).out.trim();
  if (gitDir) {
    const exclude = path.resolve(dir, gitDir);
    const now = await fs.readFile(exclude, "utf8").catch(() => "");
    if (!now.split("\n").includes(`/${ATTACH_DIR}/`)) {
      await fs.mkdir(path.dirname(exclude), { recursive: true });
      await fs.appendFile(exclude, `\n/${ATTACH_DIR}/\n`);
    }
  }
  const lines: string[] = [];
  for (const [i, f] of files.entries()) {
    if (!f.path.startsWith("ceo/")) continue;
    const safe = `${i + 1}-${f.name.replace(/[^\w.\-() ]+/g, "_").slice(-120)}`;
    try {
      await bucket().file(f.path).download({ destination: path.join(out, safe) });
      lines.push(`- ${ATTACH_DIR}/${safe}${f.type ? ` (${f.type})` : ""}`);
      log(`📎 ${f.name}`);
    } catch (err) {
      log(`⚠ ${f.name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (!lines.length) return "";
  return [
    "",
    "",
    "The CEO attached these files (in the repository root, not committed — read them with your tools; copy one into the project only if the request needs it):",
    ...lines,
  ].join("\n");
}
