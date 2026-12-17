#!/usr/bin/env bash
# #331 route-end after-captures, post-PR841, own-build on the Mac.
# Builds public/ from this commit (Metal poster path), records check:plan
# without letting it stop anything, cuts the loose tile tree, serves it with
# python3's static server, captures Union z16 / Colfax z16 / route A Union z16
# in light and dark, then commits every capture, debug dump and log at the end.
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
  echo "node: $(node --version)"
} | tee "$OUT/build.txt"

# Own-build: public/data, the sheets and the poster come from this commit's code
# and RTD's current data, not from a copied build.
if [ ! -d node_modules ]; then
  npm ci --ignore-scripts --no-audit --no-fund || { echo "npm ci failed" | tee -a "$OUT/build.txt"; exit 1; }
fi
npm run build:data > "$OUT/build-data.log" 2>&1
rc=$?
echo "build:data exit: $rc" | tee -a "$OUT/build.txt"
if [ "$rc" -ne 0 ]; then
  tail -50 "$OUT/build-data.log" | tee -a "$OUT/build.txt"
  exit "$rc"
fi

# Recorded, never fatal: a missing basenames.json or unrecorded gave-way
# changes must not stop the captures.
npm run check:plan > "$OUT/check-plan.txt" 2>&1
echo "check:plan exit: $?" | tee -a "$OUT/build.txt"

# build:data packs tiles and removes the loose tree; ?tiles=loose reads the
# individual .pbf files, so cut them again (tiles.mjs packs but keeps loose).
node scripts/tiles.mjs > "$OUT/tiles.log" 2>&1
echo "tiles exit: $?" | tee -a "$OUT/build.txt"

python3 -m http.server "$PORT" --directory public > "$OUT/serve.log" 2>&1 &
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
git add -A qa/331-route-ends
git -c user.name="mac-job" -c user.email="mac-job@localhost" commit -q -m "Refs #331: post-PR841 route-end after-captures (Union/Colfax/route A z16)" || true
git log --oneline -3 | tee -a "$OUT/build.txt"
exit "$status"
