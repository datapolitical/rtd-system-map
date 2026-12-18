#!/usr/bin/env bash
# Run the scorecard-fixes captures on a machine with a browser (the Mac):
#   bash qa/scorecard-fixes/run.sh --out before [--only regional,downtown]
set -euo pipefail
cd "$(dirname "$0")/../.."
bash scripts/job-prepare.sh
PORT="${PORT:-8799}" LIVE_PORT="${LIVE_PORT:-8800}" npm run dev > /tmp/scorecard-fixes-dev.log 2>&1 &
dev=$!
trap 'kill "$dev" 2>/dev/null || true; pkill -f "wrangler pages dev public --port $PORT" 2>/dev/null || true' EXIT
for _ in $(seq 1 180); do
  curl -sf "http://127.0.0.1:$PORT/" > /dev/null && break
  sleep 1
done
node qa/scorecard-fixes/capture.mjs --base "http://127.0.0.1:$PORT/" "$@"
