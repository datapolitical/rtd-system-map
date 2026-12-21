#!/usr/bin/env bash
# #1035 probe job: fresh build (job-prepare from #1015), dev server, probe spec.
# Runs as a --engine command job (shell script, no model).
set -u
bash scripts/job-prepare.sh
cp qa/1035-handoff/probe.spec.mjs qa/checks/zz-1035-handoff.spec.mjs
node scripts/dev.mjs site > qa/1035-handoff/dev-server.log 2>&1 &
srv=$!
trap 'kill $srv 2>/dev/null' EXIT
for _ in $(seq 1 180); do
  if curl -sf http://127.0.0.1:8788/ -o /dev/null 2>/dev/null; then break; fi
  if ! kill -0 "$srv" 2>/dev/null; then echo "dev server exited early"; tail -30 qa/1035-handoff/dev-server.log; exit 1; fi
  sleep 1
done
if ! curl -sf http://127.0.0.1:8788/ -o /dev/null 2>/dev/null; then
  echo "dev server never answered on 8788"; tail -30 qa/1035-handoff/dev-server.log; exit 1
fi
start=$(date +%s)
npx playwright test -c qa/playwright.config.mjs qa/checks/zz-1035-handoff.spec.mjs --reporter=line > qa/1035-handoff/probe.log 2>&1
rc=$?
echo "PROBE exit=$rc seconds=$(( $(date +%s) - start ))"
cat qa/1035-handoff/probe.log
# Keep the dev server log's tile/serve lines with the evidence.
grep -E 'recut|Cut .* tiles|needs tile zooms|Starting local|Ready on' qa/1035-handoff/dev-server.log | head -40 || true
exit $rc
