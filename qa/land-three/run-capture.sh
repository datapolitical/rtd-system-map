#!/usr/bin/env bash
# Runs the Spanish captures for the merged #1197/#1198/#1212 branch in a
# GitHub command job: builds the map data (skipping the poster, which needs a
# browser install), starts the dev server, captures, and commits the PNGs so
# the job's branch carries them back.
set -euo pipefail
npm ci --no-audit --no-fund
# The runner unpacks the live build into public/ before the job; reuse it. Only
# build the map data (minus the poster step, which installs its own browser)
# when it is not there.
if [ -f public/data/directory.json ] && [ -f public/tiles/archives.json ]; then
  echo "reusing the build already in public/"
else
  timeout 1500 bash -c 'node scripts/build-data.mjs && node scripts/vendor.mjs && node scripts/basenames.mjs && node scripts/tiles.mjs && node scripts/live-tiles.mjs && node scripts/pack-tiles.mjs --remove-loose'
fi
# Playwright's own Chromium may have no build for this runner image; fall back
# to the runner's Chrome.
if ! timeout 300 npx playwright install --with-deps chromium; then
  echo "playwright chromium install failed; using the runner's Chrome"
  export PW_CHANNEL=chrome
fi
npm run dev > /tmp/land-three-dev.log 2>&1 &
DEV=$!
trap 'kill $DEV 2>/dev/null || true' EXIT
ok=0
for _ in $(seq 1 90); do
  if curl -sf http://127.0.0.1:8788/ >/dev/null 2>&1; then ok=1; break; fi
  sleep 2
done
if [ "$ok" != 1 ]; then echo "dev server did not start"; tail -50 /tmp/land-three-dev.log; exit 1; fi
timeout 900 node qa/land-three/capture.mjs http://127.0.0.1:8788
git add -A qa/land-three/captures
git -c user.email=agent@local -c user.name=agent commit -m "qa: Spanish captures for merged 1197+1198+1212" || echo "nothing to commit"
