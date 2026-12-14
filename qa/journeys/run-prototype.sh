#!/usr/bin/env bash
set -uo pipefail
[ -d node_modules ] || npm ci --no-audit --no-fund
PORT=8788 npx wrangler pages dev public --port 8788 --ip 127.0.0.1 > /tmp/journey-server.log 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null || true' EXIT
for i in $(seq 1 60); do curl -fsS http://127.0.0.1:8788/ >/dev/null 2>&1 && break; sleep 2; done
node qa/journeys/prototype.mjs
echo "--- server log tail ---"; tail -5 /tmp/journey-server.log
git add -f qa/.scratch/journey-prototype/report.json qa/.scratch/journey-prototype/*.png 2>/dev/null || true
git -c user.email=agent@mini -c user.name="journey-prototype" commit -m "journey prototype evidence (#333 first step)" -- qa/.scratch/journey-prototype 2>/dev/null || echo "no evidence committed"
cat qa/.scratch/journey-prototype/report.json 2>/dev/null || echo "NO REPORT"
