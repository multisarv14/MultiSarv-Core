/** DEV-000232: nothing from a command or a reply reaches the job log through an error (`npm test`). */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

import { errorLine } from "./joblog.ts";

test("the message of an error is left out", () => {
  const line = errorLine(new Error("`secret-command` fail (1):\nsecret output\n    at /x/ceo-runner/secret-frame.ts:1:1"));
  assert.match(line, /^Error/);
  assert.doesNotMatch(line, /secret/);
});

test("a server error keeps its code and first line", () => {
  const line = errorLine(Object.assign(new Error("5 NOT_FOUND: no document\nmore"), { code: 5 }));
  assert.match(line, /code=5 5 NOT_FOUND: no document/);
  assert.doesNotMatch(line, /more/);
});

test("an uncaught error does not print its message", () => {
  const script = `import { guardJobLog } from ${JSON.stringify(new URL("./joblog.ts", import.meta.url).href)};
guardJobLog();
await Promise.reject(new Error("secret reply"));`;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /✘ \w+: Error/);
  assert.doesNotMatch(r.stdout + r.stderr, /secret/);
});
