#!/bin/bash
# Issue #891: the handoff checks for main against this build, in one job.
#   bash qa/handoff-blank/check-compare.sh <base-sha> [reps]
set -u
cd "$(dirname "$0")/../.." || exit 1
BASE_SHA=${1:?usage: check-compare.sh <base-sha> [reps]}
REPS=${2:-1}
FINAL_SHA=$(git rev-parse HEAD)
PORT=${PORT:-8788}
export URL=http://127.0.0.1:$PORT
mkdir -p qa/handoff-blank/out
node qa/perf/serve-range.mjs public "$PORT" &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null' EXIT
for _ in $(seq 1 60); do
  curl -sf -o /dev/null "$URL/data/sheets.json" && break
  sleep 1
done
for pair in "base:$BASE_SHA" "final:$FINAL_SHA"; do
  name=${pair%%:*}
  sha=${pair#*:}
  git checkout "$sha" -- public/js/sheets/drawing-handoff.js public/js/sheets/first.js || exit 1
  for rep in $(seq 1 "$REPS"); do
    npx playwright test -c qa/playwright.config.mjs steps zoom-handoff --reporter=line \
      > "qa/handoff-blank/out/$name-checks$rep.log" 2>&1
    echo "$name checks $rep exit $?"
  done
done
git checkout "$FINAL_SHA" -- public/js/sheets/drawing-handoff.js public/js/sheets/first.js
