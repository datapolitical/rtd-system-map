#!/bin/bash
# Issues #922/#923: the handoff and continuous zoom-sweep checks, before
# (base) and after (HEAD), on the Mac queue where #891 recorded them clean.
#
#   bash qa/handoff-blank/fix-checks.sh <base-sha>
set -u
cd "$(dirname "$0")/../.."
BASE=${1:?base commit sha}
FINAL=$(git rev-parse HEAD)
PORT=${PORT:-8788}
export PORT
export URL="http://127.0.0.1:$PORT"
OUT=qa/handoff-rest-922
mkdir -p "$OUT"

node qa/perf/serve-range.mjs public "$PORT" >/tmp/rtd-serve-922-checks.log 2>&1 &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null' EXIT
for i in $(seq 1 60); do
  curl -fsS "$URL/data/stations.geojson" -o /dev/null && break
  sleep 0.5
done

restore() { git checkout "$FINAL" -- public/js/sheets/drawing-handoff.js public/js/sheets/first.js; }
for pair in "before:$BASE" "after:$FINAL"; do
  phase=${pair%%:*}
  sha=${pair#*:}
  git checkout "$sha" -- public/js/sheets/drawing-handoff.js public/js/sheets/first.js || exit 1
  npx playwright test --config qa/playwright.config.mjs steps zoom-handoff > "$OUT/checks-mac-$phase.log" 2>&1
  rc=$?
  tail -20 "$OUT/checks-mac-$phase.log"
  echo "checks mac $phase exit $rc" | tee -a "$OUT/summary.txt"
done
restore
