#!/usr/bin/env bash
# #331 route-end gaps: WebKit at a desktop width on fractional zooms between
# drawings, at Union and Colfax. Draws the sheets from the data on disk with
# this branch's code, serves them with the loose tiles, captures, and commits
# the evidence to the job branch.
set -uo pipefail
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"
OUT=qa/331-route-ends/gaps
PORT="${PORT:-8788}"
mkdir -p "$OUT"
{
  echo "captured from: $(git rev-parse HEAD)"
  echo "branch: $(git branch --show-current)"
  echo "date: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "node: $(node --version)"
} | tee "$OUT/build.txt"

[ -d node_modules ] || npm ci --ignore-scripts --no-audit --no-fund || { echo "npm ci failed" | tee -a "$OUT/build.txt"; exit 1; }
npx playwright install webkit >/dev/null 2>&1 || true

# Draw the sheets from the data on disk with this branch's code (the same
# pipeline a publish runs) without downloading RTD's data again.
node scripts/vendor.mjs > "$OUT/vendor.log" 2>&1
node scripts/sheets.mjs > "$OUT/sheets.log" 2>&1
rc=$?
echo "sheets exit: $rc" | tee -a "$OUT/build.txt"
if [ "$rc" -ne 0 ]; then tail -50 "$OUT/sheets.log" | tee -a "$OUT/build.txt"; exit "$rc"; fi
node scripts/tiles.mjs > "$OUT/tiles.log" 2>&1
echo "tiles exit: $?" | tee -a "$OUT/build.txt"
node scripts/bundle-first.mjs --check > "$OUT/bundle-check.txt" 2>&1
echo "first.js bundle check exit: $?" | tee -a "$OUT/build.txt"
npm run check:plan > "$OUT/check-plan.txt" 2>&1
echo "check:plan exit: $?" | tee -a "$OUT/build.txt"

python3 -m http.server "$PORT" --directory public > "$OUT/serve.log" 2>&1 &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null || true' EXIT
for _ in $(seq 1 60); do
  curl -fsS "http://127.0.0.1:$PORT/" >/dev/null 2>&1 && break
  sleep 1
done
curl -fsS "http://127.0.0.1:$PORT/" >/dev/null || { cat "$OUT/serve.log"; echo "server did not come up" | tee -a "$OUT/build.txt"; exit 1; }

status=0
ENGINE=webkit WIDTH=1280 HEIGHT=800 node qa/331-route-ends/gap-capture.mjs "http://127.0.0.1:$PORT" || status=$?
echo "capture exit: $status" | tee -a "$OUT/build.txt"
kill "$SERVER" 2>/dev/null || true

node -e "const m=require('./qa/331-route-ends/gaps/manifest.json'); for (const s of m.shots) console.log(s.name, s.verdict.pass ? 'pass' : 'FAIL', '-', s.verdict.why)" 2>&1 | tee -a "$OUT/build.txt"

git add -A "$OUT"
git -c user.name="mac-job" -c user.email="mac-job@localhost" commit -q -m "Refs #331: WebKit desktop fractional-zoom route-end captures (Union/Colfax)" || true
tail -30 "$OUT/build.txt"
exit "$status"
