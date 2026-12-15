#!/usr/bin/env bash
# #82 stage 3, part-time excursions: the map check (this branch against the
# stage before) and before/after phone captures, in one job so they share
# builds. Run as a mac-job command on GitHub; the runner commits the PNGs and
# the diff.
set -euo pipefail
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"
# The stage this rule builds on: CLASS_MIN (ao/bus-geometry/class-min).
BASE_SHA="${BASE_SHA:-8065a8b4}"
FIND="$ROOT/qa/.scratch/82-stage3-part-time/findings"
BASE_WT="${BASE_WT:-/tmp/rtd-82-base}"
SITE="https://drawn-map.rtd-system-map.pages.dev"

[ -d node_modules ] || npm ci --ignore-scripts --no-audit --no-fund
# The runner unpacks the live build into public/; this rule changes the street
# graph, so build this branch's own data rather than reuse it.
npm run build:data

# The map's faults, from the same checks on both builds, so a difference is
# the map and not the checker.
mkdir -p "$FIND/head" "$FIND/base"
node qa/checks/report.mjs --out "$FIND/head" --url "$SITE"

git worktree add --detach "$BASE_WT" "$BASE_SHA" >/dev/null
(
  cd "$BASE_WT"
  [ -d node_modules ] || npm ci --ignore-scripts --no-audit --no-fund
  bash scripts/job-prepare.sh
  node qa/checks/report.mjs --out "$FIND/base" --url "$SITE"
)
node qa/checks/map-diff.mjs --base "$FIND/base/findings.json" --head "$FIND/head/findings.json" --out qa/82-stage3-part-time

# Both builds served: before (stage before) on 8789, after (this branch) on 8788.
serve() { ( cd "$1" && npx wrangler pages dev public --port "$2" --inspector-port 0 > "/tmp/wrangler-82-$2.log" 2>&1 & echo $! > "/tmp/wrangler-82-$2.pid" ); }
serve "$BASE_WT" 8789
serve "$ROOT" 8788
trap 'for p in /tmp/wrangler-82-8788.pid /tmp/wrangler-82-8789.pid; do [ -f "$p" ] && kill "$(cat "$p")" 2>/dev/null || true; done' EXIT
for port in 8788 8789; do
  for _ in $(seq 1 60); do curl -fs "http://127.0.0.1:$port/data/meta.json" >/dev/null 2>&1 && break; sleep 2; done
  curl -fs "http://127.0.0.1:$port/data/meta.json" >/dev/null || { cat "/tmp/wrangler-82-$port.log"; exit 1; }
done
node qa/82-stage3-part-time/capture.mjs http://127.0.0.1:8789 http://127.0.0.1:8788 qa/82-stage3-part-time

git worktree remove --force "$BASE_WT"
git add -A qa/82-stage3-part-time
git -c user.name="mac-job" -c user.email="mac-job@localhost" commit -q -m "Refs #82: part-time excursion check and captures" || true
