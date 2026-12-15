#!/usr/bin/env bash
# R1 rider-journey run (#333, step 7's remaining drivers). Runs on the queue as
# a command job: no model, no dependency install (the runner provides
# node_modules), and only this worktree.
#
# Why the recut + restamp: the worktree's built tiles can be older than the
# drawing code, and `npm run dev` then recuts them by itself (scripts/dev.mjs).
# But the opening view's archive names and byte ranges are stamped into
# public/index.html by scripts/poster.mjs, so tiles recut after that stamp
# cannot be found: the map draws ground and roads but no transit at all
# (reproduced locally, and by jobs 1167/1168 on P1). So: reuse or build the data
# (job-prepare), recut the tiles from it, restamp the poster, and only then
# drive the journey. The harness's step-1 transit guard (which polls before it
# gives up) still fails loudly on a blank map, so nothing is ever graded
# against one.
#
# R1 reads the Sunday row of every route card, so it runs one search, card and
# panel per route: give it a longer job limit than a single-card task.
set -euo pipefail
# The job runs this in the worktree's root (GitHub: GITHUB_WORKSPACE; Mac: the
# worktree dir). $0 is a temp copy of this script, so it never names the repo.
cd "${GITHUB_WORKSPACE:-$PWD}"

export PORT="${PORT:-8788}"
export LIVE_PORT="${LIVE_PORT:-8789}"
# Keep the evidence inside the repo so it comes back on the job branch (the
# queue's own OUT is a temp folder outside the worktree).
OUT="${R1_OUT:-qa/journeys/run-6-r1}"
mkdir -p "$OUT"
SITE_LOG="$OUT/site.log"

echo "== $(date '+%F %T') prepare built data"
bash scripts/job-prepare.sh

echo "== $(date '+%F %T') recut tiles from the data and restamp the opening view"
node scripts/tiles.mjs
node scripts/poster-build.mjs

echo "== $(date '+%F %T') start the site on :$PORT"
node scripts/dev.mjs >"$SITE_LOG" 2>&1 &
SITE_PID=$!
cleanup() {
  # Stop only the server this script started, by PID (never by name or port),
  # and put back the tracked public files the restamp rewrote: the evidence is
  # the journey output, not a restamped poster.
  kill "$SITE_PID" 2>/dev/null || true
  wait "$SITE_PID" 2>/dev/null || true
  git checkout -- public 2>/dev/null || true
  rm -f "$OUT/site.log.tmp"
}
trap cleanup EXIT

# Wait for the site to answer, up to ~3 minutes.
for i in $(seq 1 90); do
  if curl -fsS "http://127.0.0.1:$PORT/data/meta.json" >/dev/null 2>&1; then echo "site up after about $((i * 2))s"; break; fi
  sleep 2
  if ! kill -0 "$SITE_PID" 2>/dev/null; then echo "the site exited early:" >&2; tail -n 40 "$SITE_LOG" >&2; exit 1; fi
  [ "$i" = 90 ] && { echo "the site never answered on :$PORT" >&2; tail -n 40 "$SITE_LOG" >&2; exit 1; }
done

echo "== $(date '+%F %T') run R1 (seed 333, light)"
npm run journeys:run -- --ids R1 --seed 333 --theme light --base "http://127.0.0.1:$PORT" --out "$OUT"

echo "== $(date '+%F %T') done; evidence in $OUT"
tail -n 20 "$OUT/report.md" || true
