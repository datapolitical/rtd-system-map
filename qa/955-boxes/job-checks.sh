#!/usr/bin/env bash
# #955 unit tests and detector recall, run as a command job on a GitHub runner.
# Both are reported even when one fails, so the job's log carries the whole answer.
set -uo pipefail
[ -d node_modules ] || npm ci --ignore-scripts --no-audit --no-fund
bash scripts/job-prepare.sh
echo "=== npm test ==="
npm test
echo "npm test EXIT=$?"
echo "=== npm run check:recall ==="
npm run check:recall
echo "check:recall EXIT=$?"
exit 0
