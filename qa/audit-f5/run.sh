#!/usr/bin/env bash
# Audit F5 capture job: serve the map and screenshot Pecos/Federal in light+dark.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
bash scripts/job-prepare.sh
# Redraw sheets from the data on disk so the served tiles match this checkout.
npm run build:sheets >/tmp/build-sheets-f5.log 2>&1 || { tail -30 /tmp/build-sheets-f5.log; exit 1; }
export PORT="${PORT:-8788}"
npx wrangler pages dev public --port "$PORT" --inspector-port 0 > /tmp/wrangler-audit-f5.log 2>&1 &
DEV=$!; trap 'kill "$DEV" 2>/dev/null || true' EXIT
for _ in $(seq 1 60); do curl -fs "http://127.0.0.1:$PORT/data/meta.json" >/dev/null 2>&1 && break; sleep 2; done
curl -fs "http://127.0.0.1:$PORT/data/meta.json" >/dev/null || { cat /tmp/wrangler-audit-f5.log; exit 1; }
echo "HEAD=$(git rev-parse HEAD)"
node qa/audit-f5/capture.mjs main "http://127.0.0.1:$PORT" 2>&1 | tee /tmp/capture-f5.log
# Fail the job loudly if any view is blank, so a blank set is never reported as captures.
if grep -q 'BLANK' /tmp/capture-f5.log; then echo 'transit gate failed: at least one view is blank' >&2; exit 1; fi
git add -A qa/audit-f5
git -c user.name="mac-job" -c user.email="mac-job@localhost" commit -q -m "Refs audit F5: Pecos/Federal captures on main" || true
ls -lh qa/audit-f5/main
