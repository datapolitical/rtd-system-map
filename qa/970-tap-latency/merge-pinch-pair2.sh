#!/bin/bash
# #970 merge: zoom-handoff on the merged branch, base = main's whole app checked
# out under public/ (the qa spec and scripts stay this branch's, so both sides are
# measured the same way), two reps a side alternating. Earlier pairs swapped only
# drawing-handoff.js and main.js, which stopped being "main" once #1026 changed
# main.js by 233 lines.
set -u
BASE=${1:?usage: merge-pinch-pair2.sh <base-sha>}
FINAL=$(git rev-parse HEAD)
OUT=qa/970-tap-latency/merge-pinch-pair2
mkdir -p "$OUT"
: > "$OUT/summary.txt"
if ! npm run build:sheets > "$OUT/build.log" 2>&1; then echo "build:sheets FAILED" >> "$OUT/summary.txt"; cat "$OUT/summary.txt"; exit 0; fi
NODE_OPTIONS=--max-old-space-size=4096 node scripts/dev.mjs site > "$OUT/dev.log" 2>&1 &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null' EXIT
for _ in $(seq 1 90); do curl -sf http://127.0.0.1:8788/ >/dev/null && break; sleep 2; done
use() { if git checkout "$1" -- public/ && node scripts/bundle-first.mjs >/dev/null; then return 0; fi; return 1; }
n=0
for pair in "base:$BASE" "final:$FINAL" "final:$FINAL" "base:$BASE"; do
  name=${pair%%:*}; sha=${pair#*:}
  n=$((n+1))
  if ! use "$sha"; then echo "rep $n $name use FAILED" >> "$OUT/summary.txt"; continue; fi
  if npx playwright test -c qa/playwright.config.mjs qa/checks/zoom-handoff.spec.mjs --timeout=240000 --reporter=line > "$OUT/$n-$name.log" 2>&1; then
    echo "rep $n $name exit 0" >> "$OUT/summary.txt"
  else
    echo "rep $n $name exit nonzero" >> "$OUT/summary.txt"
  fi
  grep -E "passed|failed|flaky" "$OUT/$n-$name.log" | tail -2 >> "$OUT/summary.txt"
  grep -E "^  +\[phone" "$OUT/$n-$name.log" | sed "s/^/  rep $n $name /" | tail -8 >> "$OUT/summary.txt"
done
use "$FINAL" || true
cat "$OUT/summary.txt"
exit 0
