#!/usr/bin/env bash
# On the Mac: build data if missing, serve, capture before (base pre-fix) and after (HEAD).
# Branch layout: HEAD = this QA script commit, HEAD~1 = the fix, HEAD~2 = base (before).
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
[ -d node_modules ] || npm ci --ignore-scripts
[ -f public/data/meta.json ] || npm run build:data
PORT=8788
AFTER=$(git rev-parse HEAD); BEFORE=$(git rev-parse HEAD~2)
cp -r qa/audit-f2 /tmp/f2qa-scripts
shoot() { # $1=label $2=ref
  git checkout -q "$2"
  # Restoring the script untracked: the before ref does not carry qa/audit-f2 (tracked here).
  rm -rf qa/audit-f2; cp -r /tmp/f2qa-scripts qa/audit-f2
  npm run build:sheets >/dev/null 2>&1 || npm run build:data >/dev/null
  (npx wrangler pages dev public --port $PORT >/tmp/f2-server.log 2>&1 & echo $! >/tmp/f2.pid)
  for i in $(seq 1 30); do curl -sf http://localhost:$PORT/ >/dev/null && break; sleep 2; done
  node qa/audit-f2/capture.mjs http://localhost:$PORT "qa/audit-f2/$1"
  kill "$(cat /tmp/f2.pid)" 2>/dev/null || true; sleep 2
  python3 qa/audit-f2/transit.py "qa/audit-f2/$1" | tee "qa/audit-f2/$1-transit.txt"
}
shoot after "$AFTER"
shoot before "$BEFORE"
git checkout -q "$AFTER"
rm -rf qa/audit-f2; cp -r /tmp/f2qa-scripts qa/audit-f2
ls -la qa/audit-f2/before qa/audit-f2/after
