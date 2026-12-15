#!/usr/bin/env bash
# On the Mac: build data if missing, serve, capture before (parent) and after (HEAD).
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
[ -d node_modules ] || npm ci --ignore-scripts
[ -f public/data/meta.json ] || npm run build:data
PORT=8788
shoot() { # $1=label $2=ref
  git checkout -q "$2"
  npm run build:sheets >/dev/null 2>&1 || npm run build:data >/dev/null
  (npx wrangler pages dev public --port $PORT >/tmp/f2-server.log 2>&1 & echo $! >/tmp/f2.pid)
  for i in $(seq 1 30); do curl -sf http://localhost:$PORT/ >/dev/null && break; sleep 2; done
  node qa/audit-f2/capture.mjs http://localhost:$PORT "qa/audit-f2/$1"
  kill "$(cat /tmp/f2.pid)" 2>/dev/null || true; sleep 2
  python3 qa/audit-f2/transit.py "qa/audit-f2/$1" | tee "qa/audit-f2/$1-transit.txt"
}
shoot after HEAD
shoot before HEAD~1
git checkout -q ao/union-hall-lines-fix || git checkout -q -
ls -la qa/audit-f2/before qa/audit-f2/after
