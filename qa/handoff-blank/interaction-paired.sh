#!/bin/bash
# Issue #891 / PR #905: interaction speed on the Mac GPU, paired main vs this
# build, both themes.   bash qa/handoff-blank/interaction-paired.sh <base-sha>
set -u
cd "$(dirname "$0")/../.." || exit 1
BASE_SHA=${1:?usage: interaction-paired.sh <base-sha>}
FINAL_SHA=$(git rev-parse HEAD)
PORT=${PORT:-8788}
export PORT
OUT=qa/.scratch/handoff-blank/interaction
mkdir -p "$OUT" qa/handoff-blank/evidence
for theme in light dark; do
  for pair in "base:$BASE_SHA" "final:$FINAL_SHA"; do
    name=${pair%%:*}
    sha=${pair#*:}
    git checkout "$sha" -- public/js/sheets/drawing-handoff.js public/js/sheets/first.js || exit 1
    node qa/perf/interaction.mjs --theme "$theme" --out "$OUT/$name-$theme.json" \
      > "$OUT/$name-$theme.log" 2>&1
    echo "interaction $name $theme exit $?"
  done
done
git checkout "$FINAL_SHA" -- public/js/sheets/drawing-handoff.js public/js/sheets/first.js
cp "$OUT"/*.json qa/handoff-blank/evidence/ 2>/dev/null
