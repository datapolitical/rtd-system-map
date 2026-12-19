#!/bin/bash
# End-of-gesture pictures, in-use cost and the unit suite, paired against base.
#   bash qa/handoff-893/verify-cost.sh <base-sha>
# Reuses the live build's data and tiles from the runner, so it does not rebuild them.
set -u
cd "$(dirname "$0")/../.." || exit 1
BASE=${1:?usage: verify-cost.sh <base-sha>}
FINAL=$(git rev-parse HEAD)
OUT=qa/handoff-893
mkdir -p "$OUT"
: > "$OUT/cost-summary.txt"
NODE_OPTIONS=--max-old-space-size=4096 node scripts/dev.mjs site > /tmp/dev-893-cost.log 2>&1 &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null' EXIT
for _ in $(seq 1 90); do curl -sf http://127.0.0.1:8788/ >/dev/null && break; sleep 2; done
use() { git checkout "$1" -- public/js/sheets/drawing-handoff.js public/js/sheets/first.js || exit 1; }
for pair in "before:$BASE" "after:$FINAL"; do
  name=${pair%%:*}; sha=${pair#*:}
  use "$sha"
  node scripts/bundle-first.mjs >/dev/null || exit 1
  if node qa/handoff-893/capture-end.mjs --out "$OUT/$name"; then
    echo "capture $name: every end-of-gesture frame drew transit" >> "$OUT/cost-summary.txt"
  else
    echo "capture $name: at least one end-of-gesture frame drew no transit (see its index.json)" >> "$OUT/cost-summary.txt"
  fi
done
for rep in 1 2 3; do
  for pair in "base:$BASE" "final:$FINAL"; do
    name=${pair%%:*}; sha=${pair#*:}
    use "$sha"
    node scripts/bundle-first.mjs >/dev/null || exit 1
    PROFILES=4g node qa/perf/first-visit.mjs "http://127.0.0.1:8788/?theme=light" 1 "$OUT/first-$name-$rep.json" > "$OUT/first-$name-$rep.txt" 2>&1
    URL=http://127.0.0.1:8788 node qa/handoff-blank/pinch.mjs --browser chromium --reps 2 --out "$OUT/pinch-$name-$rep.json" > "$OUT/pinch-$name-$rep.txt" 2>&1
    echo "cost $name $rep done" >> "$OUT/cost-summary.txt"
  done
done
use "$FINAL"
node scripts/bundle-first.mjs >/dev/null
npm test > "$OUT/npm-test.log" 2>&1
echo "npm test exit $?" >> "$OUT/cost-summary.txt"
cat "$OUT/cost-summary.txt"
git status --short
