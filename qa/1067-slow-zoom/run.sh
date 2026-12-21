#!/usr/bin/env bash
# #1067 diagnosis run: serve the built site, then sweep z10 -> z16 on slow 4G
# and typical 4G with the per-frame handoff log and the PMTiles waterfall.
# Needs public/{data,tiles} (the live build on a GitHub job, or a local build).
set -uo pipefail
cd "$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
PORT=8788 npm run dev > /tmp/1067-dev.log 2>&1 &
DEV=$!
trap 'kill "$DEV" 2>/dev/null' EXIT
for _ in $(seq 1 60); do
  curl -sf http://127.0.0.1:8788/tiles/archives.json > /dev/null && break
  sleep 2
done
curl -sf http://127.0.0.1:8788/tiles/archives.json > /dev/null || { echo "dev server did not come up"; tail -50 /tmp/1067-dev.log; exit 1; }
node qa/1067-slow-zoom/measure.mjs \
  --profiles "${PROFILES:-slow4g,typical4g}" --themes "${THEMES:-light}" \
  --out "${OUT:-qa/1067-slow-zoom/evidence}" "$@"
