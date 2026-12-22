#!/usr/bin/env bash
# Runs the Spanish captures for the merged #1197/#1198/#1212 branch on a machine
# with the built map data and a browser: prepares data, starts the dev server,
# captures, and commits the PNGs so the job's branch carries them back.
set -euo pipefail
[ -d node_modules ] || npm ci --no-audit --no-fund
bash scripts/job-prepare.sh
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
