/**
 * DEV-000231: the agent (and code it may have changed: `npm ci`, checks) is kept apart from the runner's GitHub token
 * and Google Cloud key.
 *
 *  1. Environment: only the names below are passed on. Tokens, `GOOGLE_*`, `GITHUB_*`, `ACTIONS_*`, `CEO_*` are not.
 *  2. Files and processes (`CEO_SANDBOX=1`, set by `.github/workflows/ceo-task.yml` once `bwrap` works): the command
 *     runs in bubblewrap. The home folder is empty apart from what it needs (so no `~/.gitconfig` with the token, no
 *     gcloud login, no key file of the job), the runner's processes are not visible, sudo / docker give no way out,
 *     and `.git` is read-only (no hooks or config for the runner's own git to run later).
 *
 * The Claude credential stays: Claude Code cannot work without it.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const KEEP =
  /^(PATH|HOME|USER|LOGNAME|SHELL|LANG|LANGUAGE|LC_\w+|TERM|TZ|TMPDIR|CI|HTTPS?_PROXY|NO_PROXY|NODE_EXTRA_CA_CERTS|npm_config_cache|CLAUDE_CONFIG_DIR|FLUTTER_\w+|PUB_\w+|DART_\w+|JAVA_HOME\w*|ANDROID_\w+|GRADLE_\w+)$/;

/** git identity inside the sandbox (`~/.gitconfig` is not there). */
const GIT_ID = {
  GIT_AUTHOR_NAME: "Sarvi",
  GIT_AUTHOR_EMAIL: "293047400+multisarv14@users.noreply.github.com",
  GIT_COMMITTER_NAME: "Sarvi",
  GIT_COMMITTER_EMAIL: "293047400+multisarv14@users.noreply.github.com",
};

export function agentEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return { ...Object.fromEntries(Object.entries(env).filter(([k]) => KEEP.test(k))), ...GIT_ID };
}

export const sandboxOn = () => process.env.CEO_SANDBOX === "1";
/** No sandbox and not turned off on purpose (`CEO_SANDBOX=0`): no task may run. */
export const sandboxMissing = (env: NodeJS.ProcessEnv = process.env) => env.CEO_SANDBOX !== "1" && env.CEO_SANDBOX !== "0";

/** `bwrap` arguments that run `cmd` with `cwd` as the only project folder it can write to. */
export function bwrapArgs(cwd: string, cmd: string[], env: NodeJS.ProcessEnv = process.env, exists: (p: string) => boolean = fs.existsSync): string[] {
  const home = env.HOME || os.homedir();
  const ceoHome = env.CEO_HOME || path.join(home, ".ceo-runner");
  const args = ["--die-with-parent", "--unshare-pid", "--unshare-ipc", "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc", "--tmpfs", "/tmp"];
  // Hidden first, needed folders bound back afterwards (order matters for bwrap).
  for (const dir of [home, env.RUNNER_TEMP, env.GITHUB_WORKSPACE, "/run/user"]) if (dir && exists(dir)) args.push("--tmpfs", dir);
  for (const sock of ["/run/docker.sock", "/run/containerd/containerd.sock"]) if (exists(sock)) args.push("--ro-bind", "/dev/null", sock);
  const writable = [
    env.CLAUDE_CONFIG_DIR || path.join(home, ".claude"),
    path.join(home, ".npm"),
    env.PUB_CACHE || path.join(home, ".pub-cache"),
    path.join(home, ".dart-tool"),
    path.join(home, ".config", "flutter"),
    env.FLUTTER_ROOT,
  ];
  for (const dir of writable) if (dir) args.push("--bind-try", dir, dir);
  // A project folder of the runner is writable; anything else (e.g. the runner's own folder) is read-only.
  args.push(cwd.startsWith(ceoHome + path.sep) ? "--bind" : "--ro-bind", cwd, cwd);
  const dotGit = path.join(cwd, ".git");
  if (exists(dotGit)) {
    args.push("--ro-bind", dotGit, dotGit);
    // A worktree's `.git` is a file that points into the main clone: that `.git` is needed for status / diff.
    const common = commonGitDir(dotGit);
    if (common) args.push("--ro-bind", common, common);
  }
  return [...args, "--chdir", cwd, "--", ...cmd];
}

/** `gitdir: <clone>/.git/worktrees/<name>` → `<clone>/.git`; null for a normal clone. */
function commonGitDir(dotGit: string): string | null {
  try {
    const dir = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(dotGit, "utf8"))?.[1]?.trim();
    return dir ? path.resolve(path.dirname(dotGit), dir, "..", "..") : null;
  } catch {
    return null; // a folder, not a file
  }
}

/** Program + arguments for a command that must not see the runner's credentials. */
export function isolated(cwd: string, cmd: string[]): [string, string[]] {
  if (!sandboxOn()) return [cmd[0]!, cmd.slice(1)];
  // Claude sessions and Flutter packages must exist on the host to survive from one sandboxed command to the next.
  const home = os.homedir();
  for (const dir of [process.env.CLAUDE_CONFIG_DIR || path.join(home, ".claude"), process.env.PUB_CACHE || path.join(home, ".pub-cache")]) fs.mkdirSync(dir, { recursive: true });
  return ["bwrap", bwrapArgs(cwd, cmd)];
}
