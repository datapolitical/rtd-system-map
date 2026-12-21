#!/bin/bash
# #970 merge verification on the merged branch: tap latency before (main) against
# after (the sliced install), both themes, with measure.mjs, and the 8-view pixel
# comparison (same.mjs). Paired base-against-final in one job, one runner, the
# way qa/handoff-893/verify-checks.sh pairs the cold-pinch checks.
#   bash qa/970-tap-latency/merge-verify.sh <base-sha> [git checkout files...]
# The base is main; the files the #970 change swaps are drawing-handoff.js and
# main.js. `use` checks out the pair from one side and rebuilds first.js, so the
# served page is wholly that side's (the page loads the modules, not just the bundle).
set -u
BASE=${1:?usage: merge-verify.sh <base-sha> [files...]}
shift
FILES="$*"
[ -z "$FILES" ] && FILES="public/js/sheets/drawing-handoff.js public/js/sheets/main.js"
FINAL=$(git rev-parse HEAD)
OUT=qa/.scratch/970-merge
mkdir -p "$OUT"
: > "$OUT/summary.txt"
npm run build:sheets > "$OUT/build.log" 2>&1 || { echo "build:sheets FAILED" >> "$OUT/summary.txt"; cat "$OUT/summary.txt"; exit 1; }
use() { git checkout "$1" -- $FILES || exit 1; node scripts/bundle-first.mjs >/dev/null || exit 1; }
for pair in "base:$BASE" "final:$FINAL"; do
  name=${pair%%:*}; sha=${pair#*:}
  use "$sha"
  for theme in light dark; do
    node qa/970-tap-latency/measure.mjs --theme "$theme" --out "$OUT/run-$name-$theme.json" > "$OUT/measure-$name-$theme.log" 2>&1
    echo "measure $name $theme exit $? (measure-$name-$theme.log)" >> "$OUT/summary.txt"
    tail -12 "$OUT/measure-$name-$theme.log" >> "$OUT/summary.txt"
  done
done
# Pixel identity, 8 views. same.mjs compares HEAD's committed bundle (the branch's,
# already committed) against the working file, which the `use base` swap sets to
# main's bundle -- so its before column is the merged branch and its after column
# is main. The pixel diff is symmetric.
use "$BASE"
node qa/970-tap-latency/same.mjs > "$OUT/same.log" 2>&1
echo "same.mjs exit $?" >> "$OUT/summary.txt"
grep -E "^(light|dark)" "$OUT/same.log" >> "$OUT/summary.txt"
use "$FINAL"
cat "$OUT/summary.txt"
git status --short
