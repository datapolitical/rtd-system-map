#!/usr/bin/env bash
# Seeded phone views for the edge letters (#31), run as a queue command job.
#
# job-prepare pattern: reuse the built map data already on disk or build it.
# The letters spec runs against a Classic archive server (qa/classic/checks
# requires one; see docs/development.md, "Classic and historical checks"),
# started here from a separate worktree of origin/classic-archive and stopped
# by PID. A transit>0 gate in the spec fails a view where no rail line was
# drawn, so a blank map can never be graded as passing.
#
# Results land in qa/classic/jobs/out/ so the job's commit brings the report
# and the captures back with the branch.
set -euo pipefail
cd "$(dirname "$0")/../../.."   # repo root (the job's worktree)
ROOT=$PWD

ARCHIVE=${ARCHIVE:-$(dirname "$ROOT")/rtd-system-map-classic}
PORT=${PORT:-8877}
RESULTS=${RESULTS:-qa/classic/jobs/out}
SPEC=${SPEC:-letters.spec.mjs}
PROJECTS=${PROJECTS:---project phone-light --project phone-dark}

echo "== $(date '+%F %T') prepare the current map data"
bash scripts/job-prepare.sh

echo "== $(date '+%F %T') classic archive worktree at $ARCHIVE"
git fetch origin classic-archive
if [ ! -d "$ARCHIVE" ]; then
  git worktree add --detach "$ARCHIVE" origin/classic-archive
fi
cd "$ARCHIVE"
[ -d node_modules ] || npm ci --ignore-scripts --no-audit --no-fund
# Its data build downloads RTD's public inputs (docs/development.md).
[ -f public/data/routes.geojson ] || npm run build

echo "== $(date '+%F %T') start the archive on :$PORT"
python3 -m http.server "$PORT" --directory public >"/tmp/classic-$PORT.log" 2>&1 &
SITE_PID=$!
cleanup() {
  # Stop only the server this script started, by PID.
  kill "$SITE_PID" 2>/dev/null || true
  wait "$SITE_PID" 2>/dev/null || true
}
trap cleanup EXIT
for i in $(seq 1 90); do
  if curl -fsS "http://127.0.0.1:$PORT/classic/" >/dev/null 2>&1 && curl -fsS "http://127.0.0.1:$PORT/data/routes.geojson" >/dev/null 2>&1; then echo "server up"; break; fi
  sleep 2
  if ! kill -0 "$SITE_PID" 2>/dev/null; then echo "the server exited early:" >&2; tail -n 40 "/tmp/classic-$PORT.log" >&2; exit 1; fi
  [ "$i" = 90 ] && { echo "the server never answered on :$PORT" >&2; tail -n 40 "/tmp/classic-$PORT.log" >&2; exit 1; }
done

echo "== $(date '+%F %T') seeded phone views (letters spec, light and dark)"
cd "$ROOT"
mkdir -p "$RESULTS"
STATUS=0
CHECK_URL="http://127.0.0.1:$PORT" \
PLAYWRIGHT_JSON_OUTPUT_FILE="$ROOT/$RESULTS/report.json" \
  npx playwright test -c qa/classic/playwright.config.mjs "$SPEC" \
    $PROJECTS --grep-invert '@deep' \
    --reporter=line,json || STATUS=$?
# Bring the captures and attached JSON back with the job's commit.
if [ -d qa/classic/checks/out ]; then cp -R qa/classic/checks/out "$RESULTS/captures" 2>/dev/null || true; fi
# A detector change also runs the recall score (qa/recall/README.md).
RECALL=0
if [ "${RUN_RECALL:-0}" = 1 ]; then
  echo "== $(date '+%F %T') recall score"
  npm run check:recall || RECALL=$?
fi
echo "== $(date '+%F %T') letters spec exit $STATUS, recall exit $RECALL; report in $RESULTS"
[ "$STATUS" = 0 ] || exit "$STATUS"
exit "$RECALL"
