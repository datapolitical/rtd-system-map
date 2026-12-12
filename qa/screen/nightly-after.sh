#!/usr/bin/env bash
# After the nightly Mac job: read its branch, update the findings list, and say what is new.
#   qa/screen/nightly-after.sh mac/screen-nightly-YYYYMMDD
#   RTD_MAC_RESULTS   the bare repository mac-job copies results into
#   RTD_SCREEN_STORE  the findings list file (outside the repository; default ~/rtd-screen/findings.json)
#   RTD_COORDINATOR   the session told about new faults (default rtd-system-map-1); RTD_NO_MESSAGE=1 only prints
# Prints "N new, N gone, N standing", and sends the coordinator new.md's titles when N new is not 0.
set -eu
branch="$1"
results="${RTD_MAC_RESULTS:-/srv/projects/git/rtd-mac-results.git}"
store="${RTD_SCREEN_STORE:-$HOME/rtd-screen/findings.json}"
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
git --git-dir="$results" archive "refs/heads/$branch" nightly-results | tar -x -C "$work"
out="$HOME/rtd-screen/last"; mkdir -p "$out"
line="$(node "$(dirname "$0")/findings-list.mjs" --input "$work/nightly-results/nightly.json" --store "$store" --out "$out")"
cp -R "$work/nightly-results/crops" "$out/" 2>/dev/null || true
echo "$line"
case "$line" in
  0\ new*) ;;
  *) [ -n "${RTD_NO_MESSAGE:-}" ] || ao send --session "${RTD_COORDINATOR:-rtd-system-map-1}" --message "Screen checks, $line. The new faults are in $out/new.md (pictures in $out/crops/); the list is $out/standing.md. To quiet one: node qa/screen/findings-list.mjs --store $store --quiet ID --reason TEXT." ;;
esac
