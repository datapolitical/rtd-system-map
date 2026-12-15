#!/usr/bin/env bash
# #82 stage 3 / #78 terminals from line ends: check:map before/after and
# before/after phone captures in one job. Run as a mac-job command job.
set -euo pipefail
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"
BASE_SHA="${BASE_SHA:-db73c511}"
FIND="$ROOT/qa/.scratch/82-stage3-line-ends/findings"
BASE_WT="${BASE_WT:-/tmp/rtd-82-lineends-base}"
SITE="https://drawn-map.rtd-system-map.pages.dev"
OUTD="$ROOT/qa/82-stage3-line-ends"

[ -d node_modules ] || npm ci --ignore-scripts --no-audit --no-fund
npm run build:data
grep -o '"transitCount":[0-9]*' public/data/meta.json | head -1 || true
mkdir -p "$FIND/head" "$FIND/base"
node qa/checks/report.mjs --out "$FIND/head" --url "$SITE"

git worktree add --detach "$BASE_WT" "$BASE_SHA" >/dev/null
(
  cd "$BASE_WT"
  [ -d node_modules ] || npm ci --ignore-scripts --no-audit --no-fund
  npm run build:data
  node qa/checks/report.mjs --out "$FIND/base" --url "$SITE"
)
node qa/checks/map-diff.mjs --base "$FIND/base/findings.json" --head "$FIND/head/findings.json" --out "$OUTD"
node qa/82-stage3-line-ends/places.mjs "$ROOT/public/data/terminals.geojson" "$BASE_WT/public/data/terminals.geojson" "$OUTD/places.json"
cat "$OUTD/diff.md" || true

serve() { ( cd "$1/public" && python3 -m http.server "$2" > "/tmp/py-82le-$2.log" 2>&1 & echo $! > "/tmp/py-82le-$2.pid" ); }
serve "$BASE_WT" 8789
serve "$ROOT" 8788
trap 'for p in /tmp/py-82le-8788.pid /tmp/py-82le-8789.pid; do [ -f "$p" ] && kill "$(cat "$p")" 2>/dev/null || true; done' EXIT
for port in 8788 8789; do
  for _ in $(seq 1 60); do curl -fs "http://127.0.0.1:$port/data/meta.json" >/dev/null 2>&1 && break; sleep 2; done
  curl -fs "http://127.0.0.1:$port/data/meta.json" >/dev/null || { cat "/tmp/py-82le-$port.log"; exit 1; }
done
node qa/82-stage3-line-ends/capture.mjs http://127.0.0.1:8789 http://127.0.0.1:8788 "$OUTD" "$OUTD/places.json"

git worktree remove --force "$BASE_WT"
git add -A qa/82-stage3-line-ends
git -c user.name="mac-job" -c user.email="mac-job@localhost" commit -q -m "Refs #82: line-ends terminals check and captures" || true
