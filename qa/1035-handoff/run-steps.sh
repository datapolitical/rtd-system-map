#!/usr/bin/env bash
# #1035: run the actual continuous-zoom-sweep check three times per theme.
set -u
bash scripts/job-prepare.sh
node scripts/dev.mjs site > qa/1035-handoff/dev-steps.log 2>&1 &
srv=$!
trap 'kill $srv 2>/dev/null' EXIT
for _ in $(seq 1 180); do
  if curl -sf http://127.0.0.1:8788/ -o /dev/null 2>/dev/null; then break; fi
  if ! kill -0 "$srv" 2>/dev/null; then echo "dev server exited early"; tail -30 qa/1035-handoff/dev-steps.log; exit 1; fi
  sleep 1
done
if ! curl -sf http://127.0.0.1:8788/ -o /dev/null 2>/dev/null; then
  echo "dev server never answered on 8788"; tail -30 qa/1035-handoff/dev-steps.log; exit 1
fi
start=$(date +%s)
npx playwright test -c qa/playwright.config.mjs qa/checks/steps.spec.mjs -g "continuous zoom sweep" --repeat-each=3 --reporter=line > qa/1035-handoff/steps.log 2>&1
rc=$?
echo "STEPS exit=$rc seconds=$(( $(date +%s) - start ))"
cat qa/1035-handoff/steps.log
exit $rc
