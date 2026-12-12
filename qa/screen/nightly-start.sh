#!/usr/bin/env bash
# The night's run, from the server (the timer in qa/screen/systemd/ runs this). It
#   1. brings the checkout up to date (git pull --ff-only) so the scripts and the brief are current;
#   2. submits the Mac job of qa/screen/nightly-job.md with no session, so the job's result message goes to nobody;
#   3. checks `mac-job status N` every 5 minutes, up to the job's limit plus 15 minutes;
#   4. when the job is done, runs nightly-after.sh on its branch (which tells the coordinator only about NEW faults);
#   5. when the job failed, was cancelled or timed out, or the list step failed, sends the coordinator ONE message with the job number.
# A night with nothing new says nothing to anyone.
#   RTD_COORDINATOR   session told about new faults and failures (required)
#   RTD_MAC_RESULTS   the bare repository mac-job copies results into (required; read by nightly-after.sh)
#   RTD_REPO          the checkout to start from (default: the current directory)
#   RTD_JOB_LIMIT_MIN the job's limit in minutes (default 60)
set -u
: "${RTD_COORDINATOR:?set RTD_COORDINATOR to the session that is told about new faults}"
: "${RTD_MAC_RESULTS:?set RTD_MAC_RESULTS to the results repository mac-job copies into}"
cd "${RTD_REPO:-.}" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
limit="${RTD_JOB_LIMIT_MIN:-60}"
tell() { ao send --session "$RTD_COORDINATOR" --message "$1" || echo "could not message $RTD_COORDINATOR: $1" >&2; }

git pull -q --ff-only || { tell "Screen checks, nightly: could not bring the checkout up to date (git pull --ff-only failed), so no job was started."; exit 1; }
day="$(date +%Y%m%d)"
branch="mac/screen-nightly-$day"
out="$(mac-job submit --branch "$branch" --base "$(git rev-parse HEAD)" --title "Screen checks: nightly $day" \
  --brief-file qa/screen/nightly-job.md --session none --timeout-min "$limit" \
  --engine opencode --model opencode-go/muse-ember-1.1-free 2>&1)" || { tell "Screen checks, nightly: the Mac job could not be submitted: $(printf '%s' "$out" | head -c 300)"; exit 1; }
job="$(printf '%s\n' "$out" | sed -n 's/^Mac job \([0-9][0-9]*\) .*/\1/p' | head -1)"
[ -n "$job" ] || { tell "Screen checks, nightly: the Mac job was submitted but its number could not be read."; exit 1; }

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
    "$here/nightly-after.sh" "$branch" || tell "Screen checks, nightly: Mac job $job finished but the findings list step failed (branch $branch)." ;;
  failed) tell "Screen checks, nightly: Mac job $job failed or was cancelled. $(printf '%s' "$status" | tail -2 | head -c 300)" ;;
  *) tell "Screen checks, nightly: Mac job $job did not finish within $((limit + 15)) minutes." ;;
esac
