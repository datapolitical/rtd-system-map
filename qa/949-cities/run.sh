#!/usr/bin/env bash
# #949: before/after captures of the wide city names, run as a mac-job command
# job on GitHub (no headless browser on mini).
#
#   qa/949-cities/run.sh
#
# The job starts from the live build's public/data and public/tiles, which have
# no basenames plan: that is what riders see now, so it is the "before".
# "After" builds the plan and bakes it into the ground tiles with this branch's
# code. Both sets use this branch's style.
set -euo pipefail
cd "${GITHUB_WORKSPACE:-$(dirname "$0")/../..}"

rm -f public/data/basenames.json
node scripts/tiles.mjs
node qa/949-cities/capture.mjs before

npm run build:basenames
node scripts/tiles.mjs
node qa/949-cities/capture.mjs after
