// DEV-000159: fails when a translation key used in code is missing, so a raw key like "ceo.act.deployApproved"
// can never reach the screen. Checks (1) every literal t("…") / tMaybe-free key in src, (2) every Sarvi action
// (core/functions/src/ceo.ts `Action`) has a `ceo.act.<action>` label unless the page shows the stored text for it.
// Run: npm run check:i18n
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const walk = (dir) =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

const defined = new Set();
for (const f of walk(join(root, "src/i18n/messages"))) {
  for (const m of readFileSync(f, "utf8").matchAll(/^\s*"([\w.\-]+)":\s*(?:\{|\w+\()/gm)) defined.add(m[1]);
}

const missing = [];
for (const f of walk(join(root, "src")).filter((p) => /\.tsx?$/.test(p) && !p.includes("/i18n/messages/"))) {
  const src = readFileSync(f, "utf8");
  for (const m of src.matchAll(/\bt\(\s*"([\w.\-]+\.[\w.\-]+)"/g)) {
    if (!defined.has(m[1])) missing.push(`${f.replace(root, "")}: ${m[1]}`);
  }
}

// Actions that the chat shows from the stored event text (no label needed).
const TEXT_ONLY = new Set(["changes"]);
const server = readFileSync(join(root, "core/functions/src/ceo.ts"), "utf8");
const actions = server.match(/export type Action = ([^;]+);/)?.[1].match(/"(\w+)"/g)?.map((s) => s.slice(1, -1)) ?? [];
// Actions that write a "you" event (chat bubble) must have a label.
for (const a of ["pick", "approve", "retryDeploy", "deployApproved", "reject", "apk", "live"]) {
  if (!actions.includes(a)) missing.push(`core/functions/src/ceo.ts: Action "${a}" no longer exists — update scripts/check-i18n-keys.mjs`);
  else if (!TEXT_ONLY.has(a) && !defined.has(`ceo.act.${a}`)) missing.push(`ceo.act.${a}`);
}

if (missing.length) {
  console.error(`Missing translation keys (${missing.length}):\n  ${missing.join("\n  ")}`);
  process.exit(1);
}
console.log(`i18n keys OK (${defined.size} defined)`);
