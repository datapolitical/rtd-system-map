#!/usr/bin/env bash
# #1122 before/after captures and warning counts, run as a mac-job command job
# on GitHub (no headless browser on mini).
#
#   qa/1122-tile-extent/run.sh
#
# "Before" restores the pre-fix scripts/lib/basemap.mjs (the commit the fix
# was made on), rebuilds the ground tiles from the live build's data and plan,
# and captures the affected names and the health-check warning count. "After"
# rebuilds with this branch's fixed bake and captures the same views. Nothing
# tracked is left modified for the job to commit except the new pictures.
set -euo pipefail
cd "${GITHUB_WORKSPACE:-$(dirname "$0")/../..}"

OLD_COMMIT=3d8ad137303b93eb400f325549489073a38f15c9
saved=$(mktemp)
cp scripts/lib/basemap.mjs "$saved"
trap 'cp "$saved" scripts/lib/basemap.mjs; rm -f "$saved"' EXIT

# The live build carries the plan; make it if this checkout's data lacks it.
if [ ! -f public/data/basenames.json ]; then node scripts/basenames.mjs; fi

# before: the bake without the out-of-range-copy omission
git show "$OLD_COMMIT:scripts/lib/basemap.mjs" > scripts/lib/basemap.mjs
node scripts/tiles.mjs
node qa/1122-tile-extent/capture.mjs before

# after: this branch's fixed bake
cp "$saved" scripts/lib/basemap.mjs
node scripts/tiles.mjs
node qa/1122-tile-extent/capture.mjs after
