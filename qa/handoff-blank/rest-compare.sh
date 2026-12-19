#!/bin/bash
# Issue #891 / #922 / #923: rest captures at Union (z11-14) and 48th/Brighton (z11)
# for main and this build, both themes, and whether the pictures differ.
#   bash qa/handoff-blank/rest-compare.sh <base-sha>
set -u
cd "$(dirname "$0")/../.." || exit 1
BASE_SHA=${1:?usage: rest-compare.sh <base-sha>}
FINAL_SHA=$(git rev-parse HEAD)
PORT=${PORT:-8788}
export URL=http://127.0.0.1:$PORT
OUT=qa/.scratch/handoff-blank/rest
mkdir -p "$OUT" qa/handoff-blank/evidence
node qa/perf/serve-range.mjs public "$PORT" &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null' EXIT
for _ in $(seq 1 60); do
  curl -sf -o /dev/null "$URL/data/sheets.json" && break
  sleep 1
done
for pair in "base:$BASE_SHA" "final:$FINAL_SHA"; do
  name=${pair%%:*}
  sha=${pair#*:}
  git checkout "$sha" -- public/js/sheets/drawing-handoff.js public/js/sheets/first.js || exit 1
  for theme in light dark; do
    node qa/handoff-blank/rest-capture.mjs --browser chromium --theme "$theme" --out "$OUT/$name" \
      > "$OUT/$name-$theme.log" 2>&1
    echo "rest $name $theme exit $?"
  done
done
git checkout "$FINAL_SHA" -- public/js/sheets/drawing-handoff.js public/js/sheets/first.js
for f in "$OUT"/base/*.png; do
  b=$(basename "$f")
  if cmp -s "$f" "$OUT/final/$b"; then echo "$b identical"; else echo "$b DIFFERS"; fi
done
cp "$OUT"/final/*.png "$OUT"/final/*.json qa/handoff-blank/evidence/ 2>/dev/null
