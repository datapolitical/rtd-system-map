#!/usr/bin/env bash
# #82 stage 3, widths near stations: check:map before/after (this branch
# against the stage before) and before/after phone captures, in one job so
# they share builds. Run as a mac-job command job; the runner commits the
# PNGs and the diff. Dependencies are prepared once (npm ci only when
# node_modules is absent); the built data is this branch's own, because the
# rule changes streets.geojson.
set -euo pipefail
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"
BASE_SHA="${BASE_SHA:-db73c511}"
FIND="$ROOT/qa/.scratch/82-stage3-widths/findings"
BASE_WT="${BASE_WT:-/tmp/rtd-82-widths-base}"
SITE="https://drawn-map.rtd-system-map.pages.dev"

[ -d node_modules ] || npm ci --ignore-scripts --no-audit --no-fund
npm run build:data

mkdir -p "$FIND/head" "$FIND/base"
node qa/checks/report.mjs --out "$FIND/head" --url "$SITE"

git worktree add --detach "$BASE_WT" "$BASE_SHA" >/dev/null
(
  cd "$BASE_WT"
  [ -d node_modules ] || npm ci --ignore-scripts --no-audit --no-fund
  npm run build:data
  node qa/checks/report.mjs --out "$FIND/base" --url "$SITE"
)
node qa/checks/map-diff.mjs --base "$FIND/base/findings.json" --head "$FIND/head/findings.json" --out qa/82-stage3-widths

node qa/82-stage3-widths/places.mjs "$ROOT/public/data/streets.geojson" "$BASE_WT/public/data/streets.geojson" qa/82-stage3-widths/places.json

serve() { ( cd "$1" && npx wrangler pages dev public --port "$2" --inspector-port 0 > "/tmp/wrangler-82w-$2.log" 2>&1 & echo $! > "/tmp/wrangler-82w-$2.pid" ); }
serve "$BASE_WT" 8789
serve "$ROOT" 8788
trap 'for p in /tmp/wrangler-82w-8788.pid /tmp/wrangler-82w-8789.pid; do [ -f "$p" ] && kill "$(cat "$p")" 2>/dev/null || true; done' EXIT
for port in 8788 8789; do
  for _ in $(seq 1 60); do curl -fs "http://127.0.0.1:$port/data/meta.json" >/dev/null 2>&1 && break; sleep 2; done
  curl -fs "http://127.0.0.1:$port/data/meta.json" >/dev/null || { cat "/tmp/wrangler-82w-$port.log"; exit 1; }
done
node qa/82-stage3-widths/capture.mjs http://127.0.0.1:8789 http://127.0.0.1:8788 qa/82-stage3-widths qa/82-stage3-widths/places.json

git worktree remove --force "$BASE_WT"
git add -A qa/82-stage3-widths
git -c user.name="mac-job" -c user.email="mac-job@localhost" commit -q -m "Refs #82: widths near stations check and captures" || true
