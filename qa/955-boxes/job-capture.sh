#!/usr/bin/env bash
# One #955 capture pass (LABEL=before or after): build the sheets, serve the map,
# capture the z13-16 and #1003 views. Submitted twice, once from origin/main and
# once from the fix, so both passes read the same seeded live build and differ
# only in the drawing.
set -euo pipefail
LABEL=${LABEL:?set LABEL=before or LABEL=after}
[ -d node_modules ] || npm ci --ignore-scripts --no-audit --no-fund
bash scripts/job-prepare.sh
npm run build:sheets
npm run dev > /tmp/dev.log 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null || true' EXIT
for _ in $(seq 1 120); do curl -sf http://127.0.0.1:8788/ >/dev/null && break; sleep 1; done
curl -sf http://127.0.0.1:8788/ >/dev/null || { tail -50 /tmp/dev.log; exit 1; }
rc=0
node qa/955-boxes/capture-zooms.mjs --out "qa/955-boxes/zooms/$LABEL" || rc=$?
if [ "$rc" -ne 0 ]; then cp /tmp/dev.log "qa/955-boxes/zooms/$LABEL/dev.log" 2>/dev/null || true; fi
exit "$rc"
