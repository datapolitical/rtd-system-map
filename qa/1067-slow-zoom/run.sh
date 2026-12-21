#!/usr/bin/env bash
# #1067: serve the built site, then measure a smooth z10 -> z16 zoom on the
# phone profiles. Two runs of the same sweep:
#   - measure-1056.mjs is the script that reported the fault (stretched time);
#   - measure.mjs is the same sweep plus the per-frame handoff log and the
#     PMTiles range waterfall, for the cause.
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
PROFILES="${PROFILES:-slow4g,typical4g}"
THEMES="${THEMES:-light}"
node qa/1067-slow-zoom/measure-1056.mjs --profiles "$PROFILES" --themes "$THEMES" --runs 1 --captures 0 \
  --out "${TIMING_OUT:-qa/1067-slow-zoom/after/timing}" "$@"
node qa/1067-slow-zoom/measure.mjs --profiles "$PROFILES" --themes "$THEMES" \
  --out "${EVIDENCE_OUT:-qa/1067-slow-zoom/after/waterfall}" "$@"
