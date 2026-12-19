#!/bin/bash
# The cold-pinch handoff done-when in one queue job.
#   bash qa/handoff-893/verify.sh <base-sha>
# Paired against main on the same runner: the two checks twice each, end-of-
# gesture pictures at Alameda and Boulder in both themes (before and after),
# paired strict-4G first visit and Union pinch frame gaps, and npm test.
set -u
cd "$(dirname "$0")/../.." || exit 1
BASE=${1:?usage: verify.sh <base-sha>}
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
bundle() { node scripts/bundle-first.mjs >/dev/null || exit 1; }
checks() { # name
  for rep in 1 2; do
    npx playwright test -c qa/playwright.config.mjs qa/checks/zoom-handoff.spec.mjs qa/checks/steps.spec.mjs --reporter=line > "$OUT/$1-checks-$rep.log" 2>&1
    echo "$1 checks $rep exit $?" >> "$OUT/summary.txt"
  done
}
for pair in "base:$BASE" "final:$FINAL"; do
  name=${pair%%:*}; sha=${pair#*:}
  use "$sha"; bundle
  checks "$name"
done
for pair in "before:$BASE" "after:$FINAL"; do
  name=${pair%%:*}; sha=${pair#*:}
  use "$sha"; bundle
  if node qa/handoff-893/capture-end.mjs --out "$OUT/$name"; then
    echo "capture $name: every end-of-gesture frame drew transit" >> "$OUT/summary.txt"
  else
    echo "capture $name: at least one end-of-gesture frame drew no transit (recorded in its index.json)" >> "$OUT/summary.txt"
  fi
done
for rep in 1 2 3; do
  for pair in "base:$BASE" "final:$FINAL"; do
    name=${pair%%:*}; sha=${pair#*:}
    use "$sha"; bundle
    PROFILES=4g node qa/perf/first-visit.mjs "http://127.0.0.1:8788/?theme=light" 1 "$OUT/first-$name-$rep.json" > "$OUT/first-$name-$rep.txt" 2>&1
    URL=http://127.0.0.1:8788 node qa/handoff-blank/pinch.mjs --browser chromium --reps 2 --out "$OUT/pinch-$name-$rep.json" > "$OUT/pinch-$name-$rep.txt" 2>&1
  done
done
use "$FINAL"; bundle
npm test > "$OUT/npm-test.log" 2>&1
echo "npm test exit $?" >> "$OUT/summary.txt"
git checkout -- public/js/sheets/drawing-handoff.js public/js/sheets/first.js 2>/dev/null
cat "$OUT/summary.txt"
git status --short
