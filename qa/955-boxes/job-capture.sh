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
NODE_OPTIONS=--max-old-space-size=4096 node scripts/dev.mjs > /tmp/dev.log 2>&1 &
DEV_PID=$!
trap 'kill -TERM $DEV_PID 2>/dev/null || true; wait $DEV_PID 2>/dev/null || true' EXIT
ready() {
  curl -sf http://127.0.0.1:8788/ >/dev/null &&
  curl -sf http://127.0.0.1:8788/tiles/archives.json | node -e 'let s="";process.stdin.on("data",(d)=>s+=d).on("end",()=>{const m=JSON.parse(s);if(!m.archives?.length)process.exit(1)})'
}
for _ in $(seq 1 120); do ready && break; sleep 1; done
ready || { tail -50 /tmp/dev.log; exit 1; }
rc=0
node qa/955-boxes/capture-zooms.mjs --out "qa/955-boxes/zooms/$LABEL" || rc=$?
if [ "$rc" -ne 0 ]; then cp /tmp/dev.log "qa/955-boxes/zooms/$LABEL/dev.log" 2>/dev/null || true; fi
exit "$rc"
