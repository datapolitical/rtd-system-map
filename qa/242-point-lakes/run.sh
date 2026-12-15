#!/usr/bin/env bash
# #242 point-named lake lettering captures, run as a mac-job command job. It
# prepares the built map data (never reinstalling node_modules), serves the site
# on PORT with wrangler pages dev, runs qa/242-point-lakes/capture.mjs and stops the
# server. The PNGs and index.json land in qa/242-point-lakes/<PHASE>/, which the job
# commits. PHASE names the folder: "before" against a checkout without the water
# lettering, "after" with it; run it once for each, switching the checkout in
# between. Other knobs (ZOOMS, TARGETS, WAIT, BASE) are documented in capture.mjs.
set -euo pipefail
cd "${GITHUB_WORKSPACE:-$(git rev-parse --show-toplevel)}"
export PORT="${PORT:-8788}"

bash scripts/job-prepare.sh

npx wrangler pages dev public --port "$PORT" --inspector-port 0 > /tmp/wrangler-242-point-lakes.log 2>&1 &
DEV=$!
trap 'kill "$DEV" 2>/dev/null || true' EXIT
for _ in $(seq 1 60); do
  curl -fs "http://127.0.0.1:$PORT/data/meta.json" >/dev/null 2>&1 && break
  sleep 2
done
curl -fs "http://127.0.0.1:$PORT/data/meta.json" >/dev/null || { cat /tmp/wrangler-242-point-lakes.log; exit 1; }
echo "site up on $PORT"

PHASE="${PHASE:-after}" BASE="http://127.0.0.1:$PORT" node qa/242-point-lakes/capture.mjs

kill "$DEV" 2>/dev/null || true
ls -la "qa/242-point-lakes/${PHASE}" | head -40
