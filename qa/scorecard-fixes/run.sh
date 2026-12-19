#!/usr/bin/env bash
# Run the scorecard-fixes captures on a machine with a browser (the Mac), before and after.
#   bash qa/scorecard-fixes/run.sh [--before REF] [--only regional,downtown]
# The before capture swaps in the two map files from REF, captures, then restores them,
# so both runs use the same built data and tiles in one worktree.
set -euo pipefail
cd "$(dirname "$0")/../.."
before=origin/main
args=()
while [ "$#" -gt 0 ]; do
  case "$1" in --before) before=$2; shift 2;; *) args+=("$1"); shift;; esac
done
bash scripts/job-prepare.sh
# A cached public/data and public/tiles can come from different builds, and then the
# page draws a blank band (dev.mjs warns about exactly this). Recut both from the data
# on disk so the capture is of the code, not of a mismatched cache.
npm run build:sheets
PORT="${PORT:-8799}" LIVE_PORT="${LIVE_PORT:-8800}"
dev=""
stop() { [ -n "$dev" ] && kill "$dev" 2>/dev/null || true; pkill -f "wrangler pages dev public --port $PORT" 2>/dev/null || true; dev=""; }
trap stop EXIT
capture() {
  local out=$1
  PORT="$PORT" LIVE_PORT="$LIVE_PORT" npm run dev > "/tmp/scorecard-fixes-$out.log" 2>&1 &
  dev=$!
  for _ in $(seq 1 240); do curl -sf "http://127.0.0.1:$PORT/" > /dev/null && break; sleep 1; done
  node qa/scorecard-fixes/capture.mjs --base "http://127.0.0.1:$PORT/" --out "$out" "${args[@]}"
  stop
}
mkdir -p /tmp/scorecard-fixes-keep
cp public/js/sheets/style.js public/js/sheets/main.js /tmp/scorecard-fixes-keep/
git show "$before":public/js/sheets/style.js > public/js/sheets/style.js
git show "$before":public/js/sheets/main.js > public/js/sheets/main.js
capture before
cp /tmp/scorecard-fixes-keep/style.js /tmp/scorecard-fixes-keep/main.js public/js/sheets/
capture after
