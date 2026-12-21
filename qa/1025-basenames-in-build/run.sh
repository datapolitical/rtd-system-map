#!/usr/bin/env bash
# #1025: before/after captures of the wide city names, showing the place-name
# plan reaching the drawn map once the build runs `build:basenames` before
# `scripts/tiles.mjs`.
#
#   qa/1025-basenames-in-build/run.sh
#
# "Before" is tiles cut with no basenames plan, which is what the deploy build
# made until #1025; "after" is the same build with the plan (`npm run
# build:basenames`) baked into the ground tiles. The tracked #poster archive
# stamp is stripped while capturing (it can name another build's archives) and
# restored at the end, so nothing is committed.
set -euo pipefail
cd "${GITHUB_WORKSPACE:-$(dirname "$0")/../..}"

trap 'git checkout -- public/index.html 2>/dev/null || true' EXIT

plan=public/data/basenames.json
saved=$(mktemp)
if [ -f "$plan" ]; then cp "$plan" "$saved"; fi

# before: the tiles the deploy build cut, with no plan to bake
rm -f "$plan"
node scripts/tiles.mjs
node scripts/prepare-page.mjs
node qa/1025-basenames-in-build/capture.mjs before || echo "before capture failed; continuing to after"

# after: the plan build:data now makes, baked before the tiles are packed
if [ -s "$saved" ]; then cp "$saved" "$plan"; else npm run build:basenames; fi
node scripts/tiles.mjs
node scripts/prepare-page.mjs
node qa/1025-basenames-in-build/capture.mjs after
