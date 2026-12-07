#!/usr/bin/env bash
# Hosting build: ekach site var don app.
#
#   https://core.multisarv.com/        ← prod: nehami origin/main varun (release zalela code)
#   https://core.multisarv.com/test/   ← test: ya folder cha chalu code (commit nasla tari)
#
# Firebase hosting cha deploy purna site badalto, mhanun test deploy kartana pan prod
# origin/main varunach punha build hoto: test deploy ne prod chukun badalat nahi.
# Prod la navin code: git push origin HEAD:main ani mag hosting deploy (./deploy.sh release).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROD_REF="${PROD_REF:-origin/main}"
WT="${TMPDIR:-/tmp}/multisarv-prod-build"

cd "$ROOT"
git fetch -q origin main
echo "▶ prod build: $PROD_REF ($(git rev-parse --short "$PROD_REF"))"
git worktree remove --force "$WT" 2>/dev/null || rm -rf "$WT"
git worktree prune
git worktree add -q --detach "$WT" "$PROD_REF"
trap 'git -C "$ROOT" worktree remove --force "$WT" 2>/dev/null || true' EXIT

if cmp -s "$ROOT/package-lock.json" "$WT/package-lock.json"; then
  ln -s "$ROOT/node_modules" "$WT/node_modules"
else
  echo "  package-lock vegla ahe: prod sathi npm ci"
  (cd "$WT" && npm ci --silent)
fi
for f in "$ROOT"/.env "$ROOT"/.env.*; do if [[ -f "$f" ]]; then cp "$f" "$WT"/; fi; done
(cd "$WT" && npm run build)
rm -rf "$ROOT/dist"
cp -R "$WT/dist" "$ROOT/dist"

echo "▶ test build: working tree ($(git rev-parse --short HEAD)$(git diff --quiet HEAD -- . || echo ' + uncommitted')) → /test/"
npx tsc --noEmit
npx vite build --base /test/ --outDir dist/test --emptyOutDir
rm -f dist/test/firebase-messaging-sw.js   # push service worker prod cha ch (root var) vaparto
echo "✔ dist/ (prod) + dist/test/ (test) tayar"
