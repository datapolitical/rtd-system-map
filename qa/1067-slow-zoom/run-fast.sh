#!/usr/bin/env bash
# #1067 regression control: the existing sweep check (steps.spec) and the same
# z10 -> z16 sweep with no network throttling, on the fixed code.
set -uo pipefail
cd "$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
PORT=8788 npm run dev > /tmp/1067-dev-fast.log 2>&1 &
DEV=$!
trap 'kill "$DEV" 2>/dev/null' EXIT
for _ in $(seq 1 60); do
  curl -sf http://127.0.0.1:8788/tiles/archives.json > /dev/null && break
  sleep 2
done
curl -sf http://127.0.0.1:8788/tiles/archives.json > /dev/null || { echo "dev server did not come up"; tail -50 /tmp/1067-dev-fast.log; exit 1; }
npx playwright test -c qa/playwright.config.mjs qa/checks/steps.spec.mjs \
  --project=phone-light --project=phone-dark --reporter=line
node qa/1067-slow-zoom/measure.mjs --profiles fast --themes light --cpu 1 \
  --out "${FAST_OUT:-qa/1067-slow-zoom/after/fast}"
