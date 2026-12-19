#!/bin/bash
# Issue #891: paired Union Station pinch measure, base against this build.
#   bash qa/handoff-blank/pinch-paired.sh <base-sha> [reps]
set -u
cd "$(dirname "$0")/../.." || exit 1
BASE_SHA=${1:?usage: pinch-paired.sh <base-sha> [reps]}
REPS=${2:-3}
FINAL_SHA=$(git rev-parse HEAD)
PORT=${PORT:-8788}
export URL=http://127.0.0.1:$PORT
OUT=qa/.scratch/handoff-blank/paired
mkdir -p "$OUT" qa/handoff-blank/evidence
node qa/perf/serve-range.mjs public "$PORT" &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null' EXIT
for _ in $(seq 1 60); do
  curl -sf -o /dev/null "$URL/data/sheets.json" && break
  sleep 1
done
for rep in $(seq 1 "$REPS"); do
  for pair in "base:$BASE_SHA" "final:$FINAL_SHA"; do
    name=${pair%%:*}
    sha=${pair#*:}
    git checkout "$sha" -- public/js/sheets/drawing-handoff.js public/js/sheets/first.js || exit 1
    if node qa/handoff-blank/pinch.mjs --browser chromium --reps 2 --out "$OUT/pinch-$name-$rep.json" \
      > "$OUT/pinch-$name-$rep.txt" 2>&1; then
      echo "pinch $name $rep ok"
    else
      echo "pinch $name $rep FAILED"
    fi
  done
done
git checkout "$FINAL_SHA" -- public/js/sheets/drawing-handoff.js public/js/sheets/first.js
cp "$OUT"/pinch-*.json qa/handoff-blank/evidence/ 2>/dev/null
