#!/usr/bin/env bash
# Start the night's Mac job from the server (the timer in qa/screen/systemd/ runs this). The job follows
# qa/screen/nightly-job.md; its result comes back as a message to the coordinator session, which then runs
# qa/screen/nightly-after.sh on the branch.
#   RTD_COORDINATOR   session that gets the result message (default rtd-system-map-1)
#   RTD_REPO          checkout whose main the job starts from (default the current directory)
set -eu
cd "${RTD_REPO:-.}"
git fetch -q origin main
day="$(date +%Y%m%d)"
exec mac-job submit --branch "mac/screen-nightly-$day" --base origin/main --title "Screen checks: nightly $day" \
  --brief-file qa/screen/nightly-job.md --session "${RTD_COORDINATOR:-rtd-system-map-1}" \
  --engine opencode --model opencode-go/muse-ember-1.1-free
