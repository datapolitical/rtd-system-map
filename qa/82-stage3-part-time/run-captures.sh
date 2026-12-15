#!/usr/bin/env bash
# #82 stage 3, part-time excursions: before/after phone captures only. The
# map check ran in job 1211 (0 new, 0 gone, 147 the same). The runner unpacks
# the live build into public/, so keep that build for "before", build this
# branch for "after", and take the capture places from the unsnapped input.
set -euo pipefail
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"

cp public/data/routes.geojson /tmp/routes-before.geojson
rm -rf /tmp/rtd-82-before-public
cp -a public /tmp/rtd-82-before-public

[ -d node_modules ] || npm ci --ignore-scripts --no-audit --no-fund
npm run build:data

serve() { ( cd "$1" && npx wrangler pages dev . --port "$2" --inspector-port 0 > "/tmp/wrangler-82-$2.log" 2>&1 & echo $! > "/tmp/wrangler-82-$2.pid" ); }
serve /tmp/rtd-82-before-public 8789
serve "$ROOT/public" 8788
trap 'for p in /tmp/wrangler-82-8788.pid /tmp/wrangler-82-8789.pid; do [ -f "$p" ] && kill "$(cat "$p")" 2>/dev/null || true; done' EXIT
for port in 8788 8789; do
  for _ in $(seq 1 60); do curl -fs "http://127.0.0.1:$port/data/meta.json" >/dev/null 2>&1 && break; sleep 2; done
  curl -fs "http://127.0.0.1:$port/data/meta.json" >/dev/null || { cat "/tmp/wrangler-82-$port.log"; exit 1; }
done
node qa/82-stage3-part-time/capture.mjs http://127.0.0.1:8789 http://127.0.0.1:8788 qa/82-stage3-part-time /tmp/routes-before.geojson

git add -A qa/82-stage3-part-time
git -c user.name="mac-job" -c user.email="mac-job@localhost" commit -q -m "Refs #82: part-time excursion captures" || true
