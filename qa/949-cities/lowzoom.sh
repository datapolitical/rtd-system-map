#!/usr/bin/env bash
# #949: run the low-zoom name regression against a dev server of this
# worktree, as a mac-job command job on GitHub.
#
#   qa/949-cities/lowzoom.sh
#
# The check needs the built map (the job's live build) and a server on 8788
# (qa/playwright.config.mjs has no webServer of its own).
set -euo pipefail
cd "${GITHUB_WORKSPACE:-$(dirname "$0")/../..}"

npm run dev > /tmp/dev-949.log 2>&1 &
dev=$!
cleanup() { kill "$dev" 2>/dev/null || true; pkill -P "$dev" 2>/dev/null || true; }
trap cleanup EXIT
for i in $(seq 1 90); do
  if curl -fsS http://127.0.0.1:8788/ > /dev/null 2>&1; then break; fi
  sleep 2
done
curl -fsS http://127.0.0.1:8788/ > /dev/null || { echo "dev server did not start"; tail -40 /tmp/dev-949.log; exit 1; }

npx playwright test -c qa/playwright.config.mjs qa/checks/lowzoom-names.spec.mjs
