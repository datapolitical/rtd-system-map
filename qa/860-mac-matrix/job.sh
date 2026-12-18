#!/bin/bash
# #860 Mac matrix capture job (command engine, --place mac).
# Runs the capture for one engine in the job's worktree (public/ comes from the
# protected RTD data cache, node_modules is installed by the runner: no npm ci),
# then commits what it made so mini can pull the branch back.
set -u
ENGINE="${1:-chromium}"
node qa/860-mac-matrix/capture.mjs --engine "$ENGINE"
RC=$?
git add -A qa/860-mac-matrix/captures
git -c user.name="mac-job" -c user.email="mac-job@localhost" commit -m "qa(860): $ENGINE Mac matrix captures" || true
exit "$RC"
