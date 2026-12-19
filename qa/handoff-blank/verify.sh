#!/bin/bash
# Issue #891 final verification on the Mac.
#   bash qa/handoff-blank/verify.sh <base-sha> [reps]
# Runs the unmodified sweep check, the per-frame diagnostic and handoff captures
# in Chromium and WebKit, and paired first-visit (strict 4G) and Union pinch
# measurements for the base and this build. Curated evidence is copied to
# qa/handoff-blank/evidence/ for the job runner to commit.
set -u
cd "$(dirname "$0")/../.." || exit 1
BASE_SHA=${1:?usage: verify.sh <base-sha> [reps]}
REPS=${2:-3}
FINAL_SHA=$(git rev-parse HEAD)
PORT=${PORT:-8788}
export URL=http://127.0.0.1:$PORT
OUT=qa/.scratch/handoff-blank
mkdir -p "$OUT/out" "$OUT/captures" "$OUT/paired" qa/handoff-blank/evidence
node qa/perf/serve-range.mjs public "$PORT" &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null' EXIT
for _ in $(seq 1 60); do
  curl -sf -o /dev/null "$URL/data/sheets.json" && break
  sleep 1
done

use() { git checkout "$1" -- public/js/sheets/drawing-handoff.js public/js/sheets/first.js || exit 1; }

# 1. The unmodified sweep check, twice, on this build.
use "$FINAL_SHA"
for rep in 1 2; do
  npx playwright test -c qa/playwright.config.mjs steps -g "continuous zoom sweep" --reporter=line \
    > "$OUT/out/sweep$rep.log" 2>&1
  echo "sweep $rep exit $?"
done

# 2. Per-frame diagnostic and handoff captures, both engines, both themes.
for browser in chromium webkit; do
  for theme in light dark; do
    node qa/handoff-blank/diag.mjs --browser "$browser" --theme "$theme" --reps 2 --out "$OUT/out" \
      > "$OUT/out/diag-$browser-$theme.log" 2>&1
    node qa/handoff-blank/capture.mjs --browser "$browser" --theme "$theme" --boundaries 11,13 --out "$OUT/captures" \
      > "$OUT/out/capture-$browser-$theme.log" 2>&1
    echo "diag+capture $browser $theme exit $?"
  done
done

# 3. Paired first visit (strict 4G) and pinch at Union, base against this build.
for rep in $(seq 1 "$REPS"); do
  for pair in "base:$BASE_SHA" "final:$FINAL_SHA"; do
    name=${pair%%:*}
    sha=${pair#*:}
    use "$sha"
    PROFILES=4g node qa/perf/first-visit.mjs "$URL/?theme=light" 1 "$OUT/paired/first-$name-$rep.json" \
      > "$OUT/paired/first-$name-$rep.txt" 2>&1
    node qa/handoff-blank/pinch.mjs --browser chromium --reps 2 --out "$OUT/paired/pinch-$name-$rep.json" \
      > "$OUT/paired/pinch-$name-$rep.txt" 2>&1
    echo "paired $name $rep done"
  done
done
use "$FINAL_SHA"

# 4. Curated evidence for the branch.
cp "$OUT"/out/sweep*.log qa/handoff-blank/evidence/ 2>/dev/null
for f in "$OUT"/out/*.json; do
  case "$f" in *-frames.json|*-trace.json) ;; *) cp "$f" "qa/handoff-blank/evidence/diag-$(basename "$f")" ;; esac
done
cp "$OUT"/captures/*.png qa/handoff-blank/evidence/ 2>/dev/null
for f in "$OUT"/captures/*.json; do cp "$f" "qa/handoff-blank/evidence/capture-$(basename "$f")"; done
cp "$OUT"/paired/pinch-*.json "$OUT"/paired/first-*.txt qa/handoff-blank/evidence/ 2>/dev/null
echo done
