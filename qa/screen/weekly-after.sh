#!/usr/bin/env bash
# After the weekly Mac job: read its branch, add the model's confirmed faults to the findings list, and say what is new.
#   qa/screen/weekly-after.sh mac/screen-weekly-YYYYMMDD
#   RTD_MAC_RESULTS   the bare repository mac-job copies results into (required)
#   RTD_SCREEN_STORE  the findings list file (outside the repository; default ~/rtd-screen/findings.json)
#   RTD_COORDINATOR   the session told about new faults (required unless RTD_NO_MESSAGE=1)
#   RTD_NO_MESSAGE=1  only print
# Prints "N new, N gone, N standing". Only when N new is not 0 does it message the coordinator.
# Drift check: when the job also wrote weekly-results/drift.json (look/drift.mjs, a free look.model only), one line goes to
# $HOME/rtd-screen/judge-history.jsonl (date, model, right, wrong, cannot-tell, caught, rejected); the coordinator is messaged one line
# only when right or caught falls below the floors in config look.drift.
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
# Compare this run's pin results with the previous weekly's (#1046): the newest earlier weekly branch
# that committed a weekly.json. Its pin rows are in that file; worse pins are printed and messaged.
previous=""
for ref in $(git --git-dir="$RTD_MAC_RESULTS" for-each-ref --sort=-committerdate --format='%(refname:short)' 'refs/heads/mac/screen-weekly-*'); do
  [ "$ref" = "$branch" ] && continue
  git --git-dir="$RTD_MAC_RESULTS" cat-file -e "$ref:weekly-results/weekly.json" 2>/dev/null || continue
  previous="$ref"; break
done
pinline=""
if [ -n "$previous" ]; then
  git --git-dir="$RTD_MAC_RESULTS" show "$previous:weekly-results/weekly.json" > "$work/previous-weekly.json"
  pinline="$(node "$(dirname "$0")/lib/pin-weeks.mjs" "$work/weekly-results/weekly.json" "$work/previous-weekly.json" 2>&1)" || pinline="pins: comparison against $previous failed"
  echo "$pinline"
fi
if [ -f "$work/weekly-results/drift.json" ]; then
  drift="$(node "$(dirname "$0")/look/drift.mjs" check "$work/weekly-results/drift.json" --history "$HOME/rtd-screen/judge-history.jsonl")"
  [ -z "$drift" ] || { echo "$drift"; [ -n "${RTD_NO_MESSAGE:-}" ] || ao send --session "$RTD_COORDINATOR" --message "$drift"; }
fi
case "$line" in
  0\ new*) ;;
  *) [ -n "${RTD_NO_MESSAGE:-}" ] || ao send --session "$RTD_COORDINATOR" --message "Screen checks, weekly model run, $line. The new faults are in $out/new.md. To quiet one: node qa/screen/findings-list.mjs --store $store --quiet ID --reason TEXT." ;;
esac
case "$pinline" in
  *"got worse"*) [ -n "${RTD_NO_MESSAGE:-}" ] || ao send --session "$RTD_COORDINATOR" --message "Screen checks, weekly pins: ${pinline#pins: }" ;;
esac
