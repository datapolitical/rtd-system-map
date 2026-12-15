#!/usr/bin/env bash
# P1 rider-journey run (#333, step 7's remaining drivers). Runs on the map-job
# machine as a command job: no model, no dependency install (the job runner
# provides node_modules and the built map data), and only this worktree.
#
# job-prepare pattern: reuse the built data already on disk (public/data +
# public/tiles) or build it; the harness's step-1 guard then fails loudly if
# the transit layers never drew, so a blank map is never graded.
set -euo pipefail
# The job runs this in the worktree's root (GitHub: GITHUB_WORKSPACE; Mac: the
# worktree dir). $0 is a temp copy of this script, so it never names the repo.
cd "${GITHUB_WORKSPACE:-$PWD}"

export PORT="${PORT:-8788}"
export LIVE_PORT="${LIVE_PORT:-8789}"
OUT="${OUT:-qa/journeys/run-4-p1}"

echo "== $(date '+%F %T') prepare built data"
bash scripts/job-prepare.sh

echo "== $(date '+%F %T') start the site on :$PORT"
node scripts/dev.mjs >"/tmp/p1-site-$PORT.log" 2>&1 &
SITE_PID=$!
cleanup() {
  # Stop only the server this script started, by PID (never by name or port).
  kill "$SITE_PID" 2>/dev/null || true
  wait "$SITE_PID" 2>/dev/null || true
}
trap cleanup EXIT

# Wait for the site to answer, up to ~3 minutes (the first build may recut tiles).
for i in $(seq 1 90); do
  if curl -fsS "http://127.0.0.1:$PORT/data/meta.json" >/dev/null 2>&1; then echo "site up after ${i}0s-ish"; break; fi
  sleep 2
  if ! kill -0 "$SITE_PID" 2>/dev/null; then echo "the site exited early:" >&2; tail -n 40 "/tmp/p1-site-$PORT.log" >&2; exit 1; fi
  [ "$i" = 90 ] && { echo "the site never answered on :$PORT" >&2; tail -n 40 "/tmp/p1-site-$PORT.log" >&2; exit 1; }
done

echo "== $(date '+%F %T') run P1 (seed 333, light)"
npm run journeys:run -- --ids P1 --seed 333 --theme light --base "http://127.0.0.1:$PORT" --out "$OUT"

echo "== $(date '+%F %T') done; evidence in $OUT"
