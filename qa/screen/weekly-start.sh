#!/usr/bin/env bash
# The week's model run, from the server (the timer in qa/screen/systemd/ runs this). The same steps as nightly-start.sh:
#   0. the usage guard (usage-guard.mjs): when the Codex plan's weekly use is 90% or more, no job is started and the coordinator gets one line;
#   1. brings the checkout up to date (git pull --ff-only);
#   2. submits the Mac job of qa/screen/weekly-job.md with no session. The agent that follows the brief stays on the free model;
#      only the model step inside check:screen:weekly uses the model named by look.model in config.mjs;
#   3. checks `mac-job status N` every 5 minutes, up to the job's limit plus 15 minutes;
#   4. when the job is done, runs weekly-after.sh on its branch (which tells the coordinator only about NEW faults);
#   5. when the job failed, was cancelled or timed out, or the list step failed, sends the coordinator ONE message with the job number.
#   RTD_COORDINATOR   session told about new faults, a skipped run and failures (required)
#   RTD_MAC_RESULTS   the bare repository mac-job copies results into (required; read by weekly-after.sh)
#   RTD_REPO          the checkout to start from (default: the current directory)
#   RTD_JOB_LIMIT_MIN the job's limit in minutes (default 90)
#   RTD_USAGE_URL, RTD_USAGE_HOST   the usage snapshot and its Host header (optional; unset means no guard)
set -u
: "${RTD_COORDINATOR:?set RTD_COORDINATOR to the session that is told about new faults}"
: "${RTD_MAC_RESULTS:?set RTD_MAC_RESULTS to the results repository mac-job copies into}"
cd "${RTD_REPO:-.}" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
limit="${RTD_JOB_LIMIT_MIN:-90}"
tell() { ao send --session "$RTD_COORDINATOR" --message "$1" || echo "could not message $RTD_COORDINATOR: $1" >&2; }

if why="$(node "$here/usage-guard.mjs" --limit 90)"; then :; else
  [ "$?" -eq 3 ] && { tell "Screen checks, weekly: skipped this week's model run: $why."; exit 0; }
fi
git pull -q --ff-only || { tell "Screen checks, weekly: could not bring the checkout up to date (git pull --ff-only failed), so no job was started."; exit 1; }
day="$(date +%Y%m%d)"
branch="mac/screen-weekly-$day"
out="$(mac-job submit --branch "$branch" --base "$(git rev-parse HEAD)" --title "Screen checks: weekly model run $day" \
  --brief-file qa/screen/weekly-job.md --session none --timeout-min "$limit" \
  --engine opencode --model opencode-go/muse-ember-1.1-free 2>&1)" || { tell "Screen checks, weekly: the Mac job could not be submitted: $(printf '%s' "$out" | head -c 300)"; exit 1; }
job="$(printf '%s\n' "$out" | sed -n 's/^Mac job \([0-9][0-9]*\) .*/\1/p' | head -1)"
[ -n "$job" ] || { tell "Screen checks, weekly: the Mac job was submitted but its number could not be read."; exit 1; }

deadline=$(( $(date +%s) + (limit + 15) * 60 ))
state=""
while [ "$(date +%s)" -lt "$deadline" ]; do
  sleep 300
  status="$(mac-job status "$job" 2>&1)"
  case "$status" in
    *"done at"*) state=done; break ;;
    *"failed at"*|*"cancelled"*) state=failed; break ;;
  esac
done
case "$state" in
  done)
    "$here/weekly-after.sh" "$branch" || tell "Screen checks, weekly: Mac job $job finished but the findings list step failed (branch $branch)." ;;
  failed) tell "Screen checks, weekly: Mac job $job failed or was cancelled. $(printf '%s' "$status" | tail -2 | head -c 300)" ;;
  *) tell "Screen checks, weekly: Mac job $job did not finish within $((limit + 15)) minutes." ;;
esac
