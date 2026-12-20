#!/usr/bin/env bash
# #955 z13-16 before/after captures, run as a command job on a GitHub runner.
# One data build, two drawings: origin/main's sheets.mjs (before) then this
# branch's (after), so a pixel difference is the fix and not a data drift.
set -euo pipefail
[ -d node_modules ] || npm ci --ignore-scripts --no-audit --no-fund
bash scripts/job-prepare.sh
BEFORE=e4b530025af724e12ffec398052b5aed5e65fd03   # origin/main when the branch was made

capture() {
  local label=$1
  npm run build:sheets
  npm run dev > "/tmp/dev-$label.log" 2>&1 &
  local pid=$!
  for _ in $(seq 1 120); do curl -sf http://127.0.0.1:8788/ >/dev/null && break; sleep 1; done
  curl -sf http://127.0.0.1:8788/ >/dev/null || { tail -40 "/tmp/dev-$label.log"; kill "$pid" 2>/dev/null || true; return 1; }
  local rc=0
  node qa/955-boxes/capture-zooms.mjs --out "qa/955-boxes/zooms/$label" || rc=$?
  kill "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
  return "$rc"
}

git show "$BEFORE:scripts/lib/sheets.mjs" > scripts/lib/sheets.mjs
capture before
git checkout -- scripts/lib/sheets.mjs
capture after
