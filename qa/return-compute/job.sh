#!/usr/bin/env bash
# Runs the paired A/B opening-window harness on the Mac runner.
# A is the baseline tree (BASE_REF, default origin/main), B is this job's checkout.
# Both roots share the one built data set: only tracked source differs between them,
# and public/data, public/tiles and public/vendor are gitignored build output.
set -euo pipefail
cd "$(dirname "$0")/../.."
BASE_REF="${BASE_REF:-origin/main}"
RUNS="${RUNS:-5}"
THEMES="${THEMES:-light,dark}"
OUT="${OUT:-qa/.scratch/return-compute/ab.json}"
SHOTS="${SHOTS:-qa/.scratch/return-compute/shots}"
[ -d node_modules ] || npm ci --ignore-scripts --no-audit --no-fund
bash scripts/job-prepare.sh
mkdir -p qa/.scratch/return-compute
rm -rf /tmp/rc-base && mkdir -p /tmp/rc-base
git archive "$BASE_REF" | tar -x -C /tmp/rc-base
for d in data tiles vendor; do
  [ -e "public/$d" ] || { echo "missing public/$d" >&2; exit 1; }
  rm -rf "/tmp/rc-base/public/$d"
  cp -a "public/$d" "/tmp/rc-base/public/$d"
done
[ -e /tmp/rc-base/public/index.html ] || { echo "base tree has no public/index.html" >&2; exit 1; }
node qa/return-compute/ab.mjs --a /tmp/rc-base/public --b "$PWD/public" \
  --runs "$RUNS" --themes "$THEMES" --out "$OUT" --shots "$SHOTS"
