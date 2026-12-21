#!/bin/bash
# One end-of-gesture capture run on this build, with the handoff state of the
# frame recorded. Reuses the runner's live build data and tiles.
#   bash qa/handoff-893/capture-only.sh
set -u
cd "$(dirname "$0")/../.." || exit 1
OUT=qa/handoff-893
mkdir -p "$OUT"
: > "$OUT/capture-summary.txt"
node scripts/bundle-first.mjs >/dev/null || exit 1
NODE_OPTIONS=--max-old-space-size=4096 node scripts/dev.mjs site > /tmp/dev-893-cap.log 2>&1 &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null' EXIT
for _ in $(seq 1 90); do curl -sf http://127.0.0.1:8788/ >/dev/null && break; sleep 2; done
if node qa/handoff-893/capture-end.mjs --out "$OUT/after"; then
  echo "capture after: transit in every end frame" >> "$OUT/capture-summary.txt"
else
  echo "capture after: a blank end frame (see after/index.json)" >> "$OUT/capture-summary.txt"
fi
cat "$OUT/capture-summary.txt"
