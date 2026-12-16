#!/usr/bin/env bash
# #243 capture job: reuse the build the runner provides (job-prepare is
# idempotent and installs nothing when public/data is already there), serve the
# site, then take the light+dark captures at each view.
set -euo pipefail
# The job runs from the checked-out worktree root.
pwd
bash scripts/job-prepare.sh
# Own build: the runner's live build can be older than this code (530 commits
# behind on the first try, and the tile loader drew nothing). Recut the tiles
# from the data on disk and the committed basemap with this checkout's code.
# No install: the runner already ran npm ci.
node scripts/tiles.mjs
npm run dev > /tmp/landmark-dev.log 2>&1 &
DEV=$!
trap 'kill "$DEV" 2>/dev/null || true' EXIT
for _ in $(seq 1 90); do
  if curl -fsS "http://127.0.0.1:${PORT:-8788}/" >/dev/null 2>&1; then break; fi
  sleep 1
done
curl -fsS "http://127.0.0.1:${PORT:-8788}/" >/dev/null
node qa/landmark-grounds/capture.mjs
