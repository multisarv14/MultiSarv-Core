#!/usr/bin/env node
/**
 * Template varun navin project folder banavto (Step 3 "Navin project" ha script vaparnar).
 *
 *   node ceo-templates/init.mjs --out ../garage-pro --name "Garage Pro" \
 *     --firebase garage-pro-a1b2 --android-id com.multisarv.garagepro --parts web,api,mobile
 *
 * Template swatah chalnara project ahe (checks pass hotat); ithe fakt tyatle default naav badalto.
 */
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const TEMPLATE = join(dirname(fileURLToPath(import.meta.url)), "fullstack");
const PARTS = ["web", "api", "mobile"];

/** Template madhle default → navin project che. */
const DEFAULTS = {
  name: "CEO Template",
  firebase: "ceo-template-project",
  androidId: "com.multisarv.ceotemplate",
};

/** Build / install che folders — copy nahi. */
const SKIP = new Set([
  "node_modules", "dist", "build", ".dart_tool", "generated", ".gradle", "Pods", ".idea", ".firebase",
  ".flutter-plugins", ".flutter-plugins-dependencies", "local.properties", ".env", "key.properties",
]);
const BINARY = /\.(png|jpe?g|webp|gif|ico|jar|jks|keystore|ttf|otf|woff2?)$/i;

function fail(msg) {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

const { values: a } = parseArgs({
  options: {
    out: { type: "string" },
    name: { type: "string" },
    firebase: { type: "string" },
    "android-id": { type: "string" },
    parts: { type: "string", default: PARTS.join(",") },
  },
});

if (!a.out) fail("--out lagto");
const name = (a.name ?? "").trim();
if (name.length < 2 || name.length > 40 || /["\\<>&]/.test(name)) fail("--name 2–40 akshar, \" \\ < > & nako");
if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(a.firebase ?? "")) fail("--firebase: Firebase project id (6–30, a-z 0-9 -)");
const parts = [...new Set(a.parts.split(",").map((p) => p.trim()).filter(Boolean))];
if (!parts.length || parts.some((p) => !PARTS.includes(p))) fail(`--parts: ${PARTS.join(", ")} madhun`);
const androidId = a["android-id"];
if (parts.includes("mobile") && !/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){1,}$/.test(androidId ?? "")) {
  fail("--android-id: udaharnarth com.multisarv.garagepro");
}
if (existsSync(a.out) && readdirSync(a.out).length) fail(`${a.out} rikama nahi`);

cpSync(TEMPLATE, a.out, {
  recursive: true,
  filter: (src) => !SKIP.has(basename(src)) && !src.endsWith(".iml"),
});
for (const p of PARTS) if (!parts.includes(p)) rmSync(join(a.out, p), { recursive: true, force: true });

const swaps = [
  [DEFAULTS.name, name],
  [DEFAULTS.firebase, a.firebase],
  ...(androidId ? [[DEFAULTS.androidId, androidId]] : []),
];
let changed = 0;
(function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path);
    else if (!BINARY.test(entry)) {
      const before = readFileSync(path, "utf8");
      const after = swaps.reduce((s, [from, to]) => s.replaceAll(from, to), before);
      if (after !== before) writeFileSync(path, after), changed++;
    }
  }
})(a.out);

// Web nasel tar Hosting nako; api nasel tar `/api` rewrite nako.
const fb = join(a.out, "firebase.json");
if (!parts.includes("web")) rmSync(fb);
else if (!parts.includes("api")) {
  const cfg = JSON.parse(readFileSync(fb, "utf8"));
  cfg.hosting.rewrites = cfg.hosting.rewrites.filter((r) => r.source !== "/api/**");
  writeFileSync(fb, `${JSON.stringify(cfg, null, 2)}\n`);
}
const claude = join(a.out, "CLAUDE.md");
writeFileSync(
  claude,
  readFileSync(claude, "utf8").replace(
    "## Rachna\n",
    `## Rachna\n\nYa project madhe fakt: ${parts.map((p) => `\`${p}/\``).join(", ")}. Baki folders nahit — tyanchya suchna lagu nahit.\n`,
  ),
);

console.log(`✓ ${a.out} — ${parts.join(", ")} (${changed} files madhe naav badalle)`);
