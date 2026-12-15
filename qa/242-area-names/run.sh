#!/usr/bin/env bash
# #242 area-lettering visual pass, run as a mac-job command job. It prepares the
# built map data (never reinstalling node_modules), serves the site on PORT with
# wrangler pages dev, runs qa/242-area-names/capture.mjs for the "after" captures,
# and stops the server. The PNGs and index.json land in qa/242-area-names/after/,
# which the job commits so the session can read them.
set -euo pipefail
# The job runs a copy of this file from a temp path, so the repo root comes from
# the checkout, not from the script's own location.
cd "${GITHUB_WORKSPACE:-$(git rev-parse --show-toplevel)}"
export PORT="${PORT:-8788}"

bash scripts/job-prepare.sh

npx wrangler pages dev public --port "$PORT" --inspector-port 0 > /tmp/wrangler-area.log 2>&1 &
DEV=$!
trap 'kill "$DEV" 2>/dev/null || true' EXIT
for _ in $(seq 1 60); do
  curl -fs "http://127.0.0.1:$PORT/data/meta.json" >/dev/null 2>&1 && break
  sleep 2
done
curl -fs "http://127.0.0.1:$PORT/data/meta.json" >/dev/null || { cat /tmp/wrangler-area.log; exit 1; }
echo "site up on $PORT"

PHASE=after BASE="http://127.0.0.1:$PORT" node qa/242-area-names/capture.mjs

kill "$DEV" 2>/dev/null || true
ls -la qa/242-area-names/after | head -40
