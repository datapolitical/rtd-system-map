#!/usr/bin/env bash
# After the weekly Mac job: read its branch, add the model's confirmed faults to the findings list, and say what is new.
#   qa/screen/weekly-after.sh mac/screen-weekly-YYYYMMDD
#   RTD_MAC_RESULTS   the bare repository mac-job copies results into (required)
#   RTD_SCREEN_STORE  the findings list file (outside the repository; default ~/rtd-screen/findings.json)
#   RTD_COORDINATOR   the session told about new faults (required unless RTD_NO_MESSAGE=1)
#   RTD_NO_MESSAGE=1  only print
# Prints "N new, N gone, N standing". Only when N new is not 0 does it message the coordinator.
set -eu
[ "$#" -ge 1 ] || { echo "usage: weekly-after.sh BRANCH" >&2; exit 64; }
if [ -z "${RTD_MAC_RESULTS:-}" ]; then echo "weekly-after: set RTD_MAC_RESULTS to the results repository mac-job copies into." >&2; exit 64; fi
if [ -z "${RTD_NO_MESSAGE:-}" ] && [ -z "${RTD_COORDINATOR:-}" ]; then echo "weekly-after: set RTD_COORDINATOR (or RTD_NO_MESSAGE=1)." >&2; exit 64; fi
branch="$1"
store="${RTD_SCREEN_STORE:-$HOME/rtd-screen/findings.json}"
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
git --git-dir="$RTD_MAC_RESULTS" archive "refs/heads/$branch" weekly-results | tar -x -C "$work"
out="$HOME/rtd-screen/last-weekly"; mkdir -p "$out"
line="$(node "$(dirname "$0")/findings-list.mjs" --weekly --input "$work/weekly-results/weekly.json" --store "$store" --out "$out")"
echo "$line"
case "$line" in
  0\ new*) ;;
  *) [ -n "${RTD_NO_MESSAGE:-}" ] || ao send --session "$RTD_COORDINATOR" --message "Screen checks, weekly model run, $line. The new faults are in $out/new.md. To quiet one: node qa/screen/findings-list.mjs --store $store --quiet ID --reason TEXT." ;;
esac
