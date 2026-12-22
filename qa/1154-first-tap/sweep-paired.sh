#!/bin/bash
# #1154: paired continuous zoom sweep, base (origin/main) against this build.
# Swaps only the two changed files between variants so the same runner, data
# and harness measure both. One run per theme x input x throttle x variant.
#   bash qa/1154-first-tap/sweep-paired.sh <base-sha>
set -u
cd "$(dirname "$0")/../.." || exit 1
BASE_SHA=${1:?usage: sweep-paired.sh <base-sha>}
FINAL_SHA=$(git rev-parse HEAD)
PORT=${PORT:-8788}
export URL=http://127.0.0.1:$PORT
OUT=qa/.scratch/1154-sweep
mkdir -p "$OUT"
node qa/perf/serve-range.mjs public "$PORT" &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null' EXIT
for _ in $(seq 1 120); do curl -sf -o /dev/null "$URL/data/sheets.json" && break; sleep 1; done
if ! git cat-file -e "$BASE_SHA^{commit}" 2>/dev/null; then git fetch origin main || exit 1; fi
for theme in light dark; do
  for input in ${INPUTS:-ease pinch wheel}; do
    for throttle in none slow4g; do
      for pair in "base:$BASE_SHA" "final:$FINAL_SHA"; do
        name=${pair%%:*}; sha=${pair#*:}
        git checkout "$sha" -- public/js/sheets/main.js public/js/sheets/first.js || exit 1
        node qa/1154-first-tap/sweep.mjs --theme "$theme" --input "$input" --throttle "$throttle" --reps 1 \
          --duration "${DURATION:-8000}" \
          --out "$OUT/$name-$theme-$input-$throttle" > "$OUT/$name-$theme-$input-$throttle.log" 2>&1
        echo "$name $theme $input $throttle exit $?"
      done
    done
  done
done
git checkout "$FINAL_SHA" -- public/js/sheets/main.js public/js/sheets/first.js
# The job branch collects only committed files; copy the small summaries (and
# one mid-sweep frame per run) where they will be picked up.
EVID=qa/1154-first-tap/sweep-out
mkdir -p "$EVID"
for d in "$OUT"/*/; do
  [ -d "$d" ] || continue
  n=$(basename "$d")
  for j in "$d"run-*.json; do [ -f "$j" ] && cp "$j" "$EVID/$n.json"; done
done
for p in "$OUT"/*/*-t50.png; do [ -f "$p" ] && cp "$p" "$EVID/"; done
echo "=== summary (zeroFrames / worstDip ratio) ==="
for f in "$OUT"/*/run-*.json; do
  [ -f "$f" ] || continue
  echo "$f"
  node -e 'const r=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); for(const x of r) console.log(`  ${x.theme} ${x.input} ${x.throttle} end=${x.endZoom.toFixed(2)} reached=${x.reached} frames=${x.frames} zero=${x.zeroFrames} ${x.zeroFrames?("at "+x.zeroZooms.join(",")):""} worstDip=${x.worstDip.ratio}`)' "$f"
done
