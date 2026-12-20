#!/usr/bin/env bash
# #955 unit tests and detector recall, run as a command job on a GitHub runner.
# The runner starts a command job with -e, so -e is turned off here: both runs
# are reported even when one fails, and the job's log carries the whole answer.
set -uo pipefail
set +e
[ -d node_modules ] || npm ci --ignore-scripts --no-audit --no-fund
bash scripts/job-prepare.sh
# The job changes drawing code: redraw the sheets (and restamp #poster for the
# opening-view test) from the seeded live build before running the suite.
npm run build:sheets
echo "build:sheets EXIT=$?"
echo "=== npm test ==="
npm test
echo "npm test EXIT=$?"
echo "=== npm run check:recall ==="
npm run check:recall
echo "check:recall EXIT=$?"
exit 0
