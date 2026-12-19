#!/bin/bash
# Paired check runs for the cold-pinch handoff: base against this build.
#   bash qa/handoff-893/verify-checks.sh <base-sha>
set -u
cd "$(dirname "$0")/../.." || exit 1
BASE=${1:?usage: verify-checks.sh <base-sha>}
FINAL=$(git rev-parse HEAD)
OUT=qa/handoff-893
mkdir -p "$OUT"
: > "$OUT/summary.txt"
npm run build:sheets || exit 1
NODE_OPTIONS=--max-old-space-size=4096 node scripts/dev.mjs site > /tmp/dev-893.log 2>&1 &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null' EXIT
for _ in $(seq 1 90); do curl -sf http://127.0.0.1:8788/ >/dev/null && break; sleep 2; done
use() { git checkout "$1" -- public/js/sheets/drawing-handoff.js public/js/sheets/first.js || exit 1; }
for pair in "base:$BASE" "final:$FINAL"; do
  name=${pair%%:*}; sha=${pair#*:}
  use "$sha"
  node scripts/bundle-first.mjs >/dev/null || exit 1
  for rep in 1 2; do
    npx playwright test -c qa/playwright.config.mjs qa/checks/zoom-handoff.spec.mjs qa/checks/steps.spec.mjs --reporter=line > "$OUT/$name-checks-$rep.log" 2>&1
    echo "$name checks $rep exit $?" >> "$OUT/summary.txt"
  done
done
use "$FINAL"
node scripts/bundle-first.mjs >/dev/null
cat "$OUT/summary.txt"
git status --short
