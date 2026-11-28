/**
 * Cloud: Claude Code session (`~/.claude/projects/<cwd>/<id>.jsonl`) job nantar core Storage var, pudhchya
 * job la parat — "ajun badal" la agent la adhicha sambhashan athvto. Worktree path pratyek job madhe sarkhach
 * (`$HOME/.ceo-runner/worktrees/<project>/<task>`), mhanun session tyach jagi parat thevta yeto.
 * Mac var kahich nahi (sessions disk var rahtat).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { bucket, CLOUD } from "./firebase.ts";

const ROOT = path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), ".claude"), "projects");
const object = (taskId: string, sessionId: string) => `ceo-sessions/${taskId}/${sessionId}.jsonl`;

function find(sessionId: string): string | null {
  if (!fs.existsSync(ROOT)) return null;
  for (const dir of fs.readdirSync(ROOT)) {
    const file = path.join(ROOT, dir, `${sessionId}.jsonl`);
    if (fs.existsSync(file)) return file;
  }
  return null;
}

export async function saveSession(taskId: string, sessionId: string) {
  if (!CLOUD) return;
  const file = find(sessionId);
  if (!file) return;
  await bucket().upload(file, {
    destination: object(taskId, sessionId),
    metadata: { contentType: "application/x-ndjson", metadata: { dir: path.basename(path.dirname(file)) } },
  });
}

/** false = session milala nahi (agent navin session ne, mool command sobat suru hoto). */
export async function restoreSession(taskId: string, sessionId: string): Promise<boolean> {
  if (!CLOUD) return true;
  if (find(sessionId)) return true;
  const f = bucket().file(object(taskId, sessionId));
  const [exists] = await f.exists();
  if (!exists) return false;
  const [meta] = await f.getMetadata();
  const dir = path.join(ROOT, String(meta.metadata?.dir ?? "restored"));
  fs.mkdirSync(dir, { recursive: true });
  await f.download({ destination: path.join(dir, `${sessionId}.jsonl`) });
  return true;
}
