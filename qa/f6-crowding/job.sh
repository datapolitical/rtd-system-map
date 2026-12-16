#!/usr/bin/env bash
# F6 evidence job: unit tests, then after captures (this branch) and before captures
# (main's drawing code) over one built dataset. Run on the Mac from the job worktree.
set -euo pipefail
node --test test/sheets.test.mjs
npm run build:data
wait_for_dev() {
  for _ in $(seq 1 180); do curl -sf http://127.0.0.1:8790/ >/dev/null && return 0; sleep 2; done
  echo "dev server did not come up" >&2
  return 1
}
PORT=8790 npm run dev > dev-after.log 2>&1 &
DEV=$!
wait_for_dev
LABEL=after node qa/f6-crowding/capture.mjs
kill "$DEV"; wait "$DEV" || true
# The same data, drawn by main's code: the before pictures.
git checkout origin/main -- scripts/lib/sheets.mjs
node scripts/sheets.mjs
PORT=8790 npm run dev > dev-before.log 2>&1 &
DEV=$!
wait_for_dev
LABEL=before node qa/f6-crowding/capture.mjs
kill "$DEV"; wait "$DEV" || true
git checkout HEAD -- scripts/lib/sheets.mjs
rm -f dev-after.log dev-before.log
git add -f qa/f6-crowding/shots-after qa/f6-crowding/shots-before
git -c user.name=myagent -c user.email=myagent@localhost commit -m "qa(F6): before/after captures of route-number crowding"
