#!/bin/bash
# #100 own-build capture: route 483 at Lincoln Station, z12-15, light and dark.
# Runs as a mac-job command job. On a fresh checkout (GitHub) it installs and
# builds RTD's data itself; where public/data is already there (the Mac) it
# only redraws the sheets with this branch's code.
set -uo pipefail
if [ ! -f public/data/directory.json ]; then
  npm ci || exit 1
  npm run build:data || exit 1
else
  npm run sheets || exit 1
fi
node scripts/tiles.mjs || exit 1
# The picked-line unit tests for this change, when the branch has them.
if [ -f test/routeline.test.mjs ]; then node --test test/routeline.test.mjs || exit 1; fi
# The picked-line fault counts for this route, kept in the job log.
node qa/pickcheck.mjs --route 483 2>&1 | tee /tmp/pickcheck-483.log || true
# The headless browser the capture needs (already installed where it is cached).
if ! node -e "require('@playwright/test')" 2>/dev/null; then npm ci || exit 1; fi
npx playwright install chromium --with-deps > /tmp/pw-install.log 2>&1 || { tail -30 /tmp/pw-install.log; exit 1; }
LOG="/tmp/rtd-483-dev-$$.log"
npm run dev > "$LOG" 2>&1 &
DEV=$!
trap 'kill "$DEV" 2>/dev/null' EXIT
for _ in $(seq 1 90); do
  curl -sf "http://127.0.0.1:${PORT}/" >/dev/null && break
  sleep 2
done
if ! curl -sf "http://127.0.0.1:${PORT}/" >/dev/null; then
  echo "dev server never answered on $PORT; log:"; tail -40 "$LOG"; exit 1
fi
node qa/100-483-lincoln/capture.mjs "${CAPTURE:-${1:-before}}"
