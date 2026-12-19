#!/bin/bash
# Issue #891 / #905: one Mac interaction run at a time, with progress lines so
# a long run does not look silent.   bash qa/handoff-blank/interaction-one.sh <base-sha>
set -u
cd "$(dirname "$0")/../.." || exit 1
BASE_SHA=${1:?usage: interaction-one.sh <base-sha>}
FINAL_SHA=$(git rev-parse HEAD)
PORT=${PORT:-8788}
export PORT
OUT=qa/.scratch/handoff-blank/interaction
mkdir -p "$OUT" qa/handoff-blank/evidence
watch() {
  local pid=$1 label=$2
  while kill -0 "$pid" 2>/dev/null; do
    sleep 30
    echo "== $(date +%T) still running: $label"
  done
}
for theme in light dark; do
  for pair in "base:$BASE_SHA" "final:$FINAL_SHA"; do
    name=${pair%%:*}
    sha=${pair#*:}
    git checkout "$sha" -- public/js/sheets/drawing-handoff.js public/js/sheets/first.js || exit 1
    echo "== $(date +%T) start $name $theme"
    node qa/perf/interaction.mjs --theme "$theme" --out "$OUT/$name-$theme.json" \
      > "$OUT/$name-$theme.log" 2>&1 &
    watch $! "$name $theme"
    echo "== $(date +%T) done $name $theme"
  done
done
git checkout "$FINAL_SHA" -- public/js/sheets/drawing-handoff.js public/js/sheets/first.js
cp "$OUT"/*.json qa/handoff-blank/evidence/ 2>/dev/null
echo ALLDONE
