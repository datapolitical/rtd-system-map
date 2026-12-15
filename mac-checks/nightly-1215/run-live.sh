#!/usr/bin/env bash
set -uo pipefail
node mac-checks/nightly-1215/cap-live.mjs qa/nightly-1215
rc=$?
git config user.email qa@local; git config user.name qa
git add -f qa/nightly-1215/live-chip-dark.png qa/nightly-1215/live-facts.json
git commit -m "qa: nightly-1215 live chip capture" || true
echo "live_rc=$rc"
exit $rc
