#!/bin/bash
# Issues #922/#923: before/after evidence in one job (run on the Mac queue,
# the named target environment: Metal Chromium, real timing).
#
#   qa/handoff-blank/fix-verify.sh <base-sha>
#
# For each of base (before) and HEAD (after), swaps in that commit's
# public/js/sheets/drawing-handoff.js and public/js/sheets/first.js, then:
#  - captures the map at rest on the Union Station band (z11, 11.5, 12, 13, 14)
#    and 48th/Brighton z11, light and dark, asserting transit is drawn
#  - measures the idle settle cost (ms from moveend to idle, renders)
#  - runs the handoff and continuous zoom-sweep checks (steps, zoom-handoff)
# Writes everything under qa/handoff-rest-922/ (tracked, so the job returns it).
set -u
cd "$(dirname "$0")/../.."
BASE=${1:?base commit sha}
FINAL=$(git rev-parse HEAD)
PORT=${PORT:-8788}
export PORT
export URL="http://127.0.0.1:$PORT"
OUT=qa/handoff-rest-922
mkdir -p "$OUT"

node qa/perf/serve-range.mjs public "$PORT" >/tmp/rtd-serve-922.log 2>&1 &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null' EXIT
for i in $(seq 1 60); do
  curl -fsS "$URL/data/stations.geojson" -o /dev/null && break
  sleep 0.5
done
if ! curl -fsS "$URL/data/stations.geojson" -o /dev/null; then
  echo "static server did not start on $URL" >&2
  tail -20 /tmp/rtd-serve-922.log >&2
  exit 1
fi

restore() { git checkout "$FINAL" -- public/js/sheets/drawing-handoff.js public/js/sheets/first.js; }

for pair in "before:$BASE" "after:$FINAL"; do
  phase=${pair%%:*}
  sha=${pair#*:}
  echo "=== $phase $sha ==="
  git checkout "$sha" -- public/js/sheets/drawing-handoff.js public/js/sheets/first.js || exit 1
  for theme in light dark; do
    if ! node qa/handoff-blank/rest-capture.mjs --browser chromium --theme "$theme" --out "$OUT/$phase"; then
      echo "rest-capture failed ($phase, $theme)" >&2
      restore
      exit 1
    fi
  done
  node qa/handoff-blank/settle-cost.mjs --theme light --reps 6 --out "$OUT/settle-$phase.json"
  echo "settle-cost exit $?" >> "$OUT/summary.txt"
  npx playwright test --config qa/playwright.config.mjs steps zoom-handoff > "$OUT/checks-$phase.log" 2>&1
  rc=$?
  tail -25 "$OUT/checks-$phase.log"
  echo "checks $phase exit $rc" | tee -a "$OUT/summary.txt"
done
restore
git status --short
