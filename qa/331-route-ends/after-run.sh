#!/usr/bin/env bash
# #331 route-end after-captures, post-PR841 (c9f45dc5). Runs inside the Mac job
# worktree: prepare the map data the job already has, record check:plan without
# letting it stop the captures, cut the loose tile tree, serve it with the simple
# static server, capture Union/Colfax/route A at z16 in light and dark, and
# commit the evidence at the end so mini can pull it.
set -uo pipefail
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"
OUT=qa/331-route-ends/after
PORT="${PORT:-8788}"
mkdir -p "$OUT"
{
  echo "captured from: $(git rev-parse HEAD)"
  echo "branch: $(git branch --show-current)"
  echo "date: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "port: $PORT"
} | tee "$OUT/build.txt"

bash scripts/job-prepare.sh || { echo "job-prepare failed" | tee -a "$OUT/build.txt"; }

# Recorded, never fatal: the diag21 build had no basenames.json and check:plan
# reported 3 unrecorded gave-way changes, unrelated to route ends. It must not
# stop the capture.
npm run check:plan > "$OUT/check-plan.txt" 2>&1
echo "check:plan exit: $?" | tee -a "$OUT/build.txt"

# Loose tile tree: ?tiles=loose then reads individual .pbf files, so a plain
# static server is enough (no PMTiles range requests).
node scripts/tiles.mjs || { echo "tiles failed" | tee -a "$OUT/build.txt"; }

node qa/perf/serve.mjs public "$PORT" > "$OUT/serve.log" 2>&1 &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null || true' EXIT
for _ in $(seq 1 60); do
  curl -fsS "http://127.0.0.1:$PORT/" >/dev/null 2>&1 && break
  sleep 1
done
curl -fsS "http://127.0.0.1:$PORT/" >/dev/null || { cat "$OUT/serve.log"; echo "server did not come up" | tee -a "$OUT/build.txt"; }

status=0
node qa/331-route-ends/after-capture.mjs "http://127.0.0.1:$PORT" || status=$?
echo "capture exit: $status" | tee -a "$OUT/build.txt"
kill "$SERVER" 2>/dev/null || true

# Commit at the end: every capture, manifest, debug dump and log on this branch.
git add -A "$OUT"
git -c user.name="mac-job" -c user.email="mac-job@localhost" commit -q -m "Refs #331: post-PR841 route-end after-captures (Union/Colfax/route A z16)" || true
exit "$status"
