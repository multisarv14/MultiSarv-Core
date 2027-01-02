/**
 * DEV-000267 follow-up: Test mode runs on its own functions codebase (`firebase.test.json`, e.g. Core's `core-test`
 * with `testApi`). It was never redeployed by a release, so Test mode kept old server code (seen 2 Jan 2027: a new
 * quotation saved as a plain invoice in Test mode). After every release that deploys live functions, the same code
 * goes to the test codebase too. Pure part here (tested in testBackend.test.ts); release.ts runs the commands.
 */

const q = (s: string) => (/^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);

/** Folder (`cd x &&`), project (`--project`) and `--only` parts of a deploy command. */
const dirOf = (cmd: string) => cmd.match(/^\s*cd\s+(['"]?)([^\s'"&;]+)\1\s*&&/)?.[2] ?? ".";
const projectOf = (cmd: string) => cmd.match(/--project[ =](['"]?)([^\s'"]+)\1/)?.[2] ?? null;
const onlyOf = (cmd: string) => cmd.match(/--only[ =](['"]?)([^\s'"]+)\1/)?.[2].split(",").filter(Boolean) ?? null;

/** True when a command that ran deployed live functions (not a `--config firebase.test.json` one). */
export function deploysFunctions(cmd: string): boolean {
  if (!/\bfirebase\s+deploy\b/.test(cmd) || /--config[ =]\S*firebase\.test\.json/.test(cmd)) return false;
  const only = onlyOf(cmd);
  return !only || only.some((o) => o === "functions" || o.startsWith("functions:"));
}

/**
 * One test-codebase deploy per folder and project whose live functions were deployed, when that folder has a
 * `firebase.test.json`. `hasTestConfig(dir)` tells whether the file exists. Deploys only functions: the test
 * database rules already go there with rulesToTestDb.
 */
export function testFunctionDeploys(ran: string[], hasTestConfig: (dir: string) => boolean): string[] {
  const out = new Set<string>();
  for (const cmd of ran) {
    if (!deploysFunctions(cmd)) continue;
    const dir = dirOf(cmd);
    const project = projectOf(cmd);
    if (!project || !hasTestConfig(dir)) continue;
    out.add(`cd ${q(dir)} && firebase deploy --only functions --config firebase.test.json --project ${q(project)} --non-interactive`);
  }
  return [...out];
}
