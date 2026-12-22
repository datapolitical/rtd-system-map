#!/usr/bin/env bash
# #1177: rebuild the first-frame bundle from a clean install, run the tests, then
# capture the empty Live state at fixed clocks on a served build.
set -euo pipefail
npm ci
node scripts/bundle-first.mjs
npm test
npm run dev -- --port 8788 > /tmp/1177-dev.log 2>&1 &
DEV=$!
trap 'kill "$DEV" 2>/dev/null || true' EXIT
for _ in $(seq 1 90); do curl -sf http://127.0.0.1:8788/ >/dev/null 2>&1 && break; sleep 2; done
curl -sf http://127.0.0.1:8788/ >/dev/null 2>&1 || { echo "dev server did not start"; cat /tmp/1177-dev.log; exit 1; }
node qa/1177-overnight/capture.mjs --url http://127.0.0.1:8788
