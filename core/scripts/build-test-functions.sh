#!/usr/bin/env bash
# Test mode backend (`core-test` codebase): functions/lib chi copy, entry = lib/testEnv.js.
# Live `core` codebase la yacha kahich sambandh nahi.
set -euo pipefail
cd "$(dirname "$0")/.."
npm --prefix functions run build
rm -rf functions-test
mkdir -p functions-test
cp -R functions/lib functions-test/lib
cp functions/package-lock.json functions-test/
# Deploy adhi Firebase code local chalvun tapasto, tyasathi packages lagtat. node_modules upload hot nahi.
ln -s ../functions/node_modules functions-test/node_modules
[ -f functions/.env ] && cp functions/.env functions-test/.env
node -e '
const fs = require("fs");
const p = JSON.parse(fs.readFileSync("functions/package.json", "utf8"));
p.name = "multisarv-core-test-functions";
p.main = "lib/testEnv.js";
delete p.scripts;
delete p.devDependencies;
fs.writeFileSync("functions-test/package.json", JSON.stringify(p, null, 2) + "\n");
'
echo "✔ functions-test tayar (entry lib/testEnv.js)"
