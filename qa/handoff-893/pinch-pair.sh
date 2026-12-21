#!/bin/bash
# Paired cold-pinch assertion run: base against this build, same runner.
#   bash qa/handoff-893/pinch-pair.sh <base-sha> [reps]
# Uses a longer per-test timeout only so the run reports the assertions
# instead of a timeout on a slow software-GL runner; the shipped check's
# timeout is unchanged.
set -u
cd "$(dirname "$0")/../.." || exit 1
BASE=${1:?usage: pinch-pair.sh <base-sha> [reps]}
REPS=${2:-2}
FINAL=$(git rev-parse HEAD)
OUT=qa/handoff-893/pinch-pair
mkdir -p "$OUT"
: > "$OUT/summary.txt"
npm run build:sheets || exit 1
NODE_OPTIONS=--max-old-space-size=4096 node scripts/dev.mjs site > /tmp/dev-893-pair.log 2>&1 &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null' EXIT
for _ in $(seq 1 90); do curl -sf http://127.0.0.1:8788/ >/dev/null && break; sleep 2; done
use() { git checkout "$1" -- public/js/sheets/drawing-handoff.js public/js/sheets/first.js || exit 1; }
for pair in "base:$BASE" "final:$FINAL"; do
  name=${pair%%:*}; sha=${pair#*:}
  use "$sha"
  node scripts/bundle-first.mjs >/dev/null || exit 1
  for rep in $(seq 1 "$REPS"); do
    npx playwright test -c qa/playwright.config.mjs zoom-handoff -g "cold pinch" --timeout=240000 --reporter=line > "$OUT/$name-$rep.log" 2>&1
    echo "$name $rep exit $?" >> "$OUT/summary.txt"
  done
done
use "$FINAL"
node scripts/bundle-first.mjs >/dev/null
cat "$OUT/summary.txt"
git status --short
