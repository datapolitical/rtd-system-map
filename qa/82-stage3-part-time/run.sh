#!/usr/bin/env bash
# #82 stage 3, part-time excursions: the map check (this branch against main's
# live map) and before/after phone captures, in one job so they share a build.
# Run as a mac-job command on GitHub; the runner commits the PNGs and diff.
set -euo pipefail
cd "${GITHUB_WORKSPACE:-$(git rev-parse --show-toplevel)}"
export PORT="${PORT:-8788}"
SITE="https://drawn-map.rtd-system-map.pages.dev"
FIND="qa/.scratch/82-stage3-part-time/findings"

[ -d node_modules ] || npm ci --ignore-scripts --no-audit --no-fund
bash scripts/job-prepare.sh

# The map's faults, from this branch's checks: on this build, and on main's
# live data (same checks), so a difference is the map, not the checker.
mkdir -p "$FIND/head" "$FIND/base"
node qa/checks/report.mjs --out "$FIND/head" --url "$SITE"
CHECK_URL="$SITE" node qa/checks/report.mjs --out "$FIND/base" --url "$SITE"
node qa/checks/map-diff.mjs --base "$FIND/base/findings.json" --head "$FIND/head/findings.json" --out qa/82-stage3-part-time

# The places the rule changes, before (main's live map) and after (this build).
npx wrangler pages dev public --port "$PORT" --inspector-port 0 > /tmp/wrangler-82-part-time.log 2>&1 &
DEV=$!
trap 'kill "$DEV" 2>/dev/null || true' EXIT
for _ in $(seq 1 60); do
  curl -fs "http://127.0.0.1:$PORT/data/meta.json" >/dev/null 2>&1 && break
  sleep 2
done
curl -fs "http://127.0.0.1:$PORT/data/meta.json" >/dev/null || { cat /tmp/wrangler-82-part-time.log; exit 1; }
node qa/82-stage3-part-time/capture.mjs "$SITE" "http://127.0.0.1:$PORT" qa/82-stage3-part-time
kill "$DEV" 2>/dev/null || true

git add -A qa/82-stage3-part-time
git -c user.name="mac-job" -c user.email="mac-job@localhost" commit -q -m "Refs #82: part-time excursion check and captures" || true
