#!/bin/bash
# #100 own-build capture: redraw the sheets from the job's built data with this
# branch's code, recut the loose tiles, serve, and capture route 483 at Lincoln.
# The mac job exports PORT; public/ (data, tiles) is set up for the job.
set -uo pipefail
npm run sheets || exit 1
node scripts/tiles.mjs || exit 1
LOG="/tmp/rtd-483-dev-$$.log"
npm run dev > "$LOG" 2>&1 &
DEV=$!
trap 'kill "$DEV" 2>/dev/null' EXIT
for _ in $(seq 1 90); do
  curl -sf "http://127.0.0.1:${PORT}/" >/dev/null && break
  sleep 2
done
if ! curl -sf "http://127.0.0.1:${PORT}/" >/dev/null; then
  echo "dev server never answered on $PORT; log:"; tail -40 "$LOG"; exit 1
fi
node qa/100-483-lincoln/capture.mjs "${1:-before}"
