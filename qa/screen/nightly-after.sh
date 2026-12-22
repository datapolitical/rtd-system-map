#!/usr/bin/env bash
# After the nightly Mac job: read its branch, update the findings list, and say what is new.
#   qa/screen/nightly-after.sh mac/screen-nightly-YYYYMMDD
#   RTD_MAC_RESULTS   the bare repository mac-job copies results into (required: no default is kept in the repository)
#   RTD_SCREEN_STORE  the findings list file (outside the repository; default ~/rtd-screen/findings.json)
#   RTD_COORDINATOR   the session told about new faults (required unless RTD_NO_MESSAGE=1)
#   RTD_NO_MESSAGE=1  only print
# Prints "N new, N gone, N standing". Only when N new is not 0 does it message the coordinator.
set -eu
[ "$#" -ge 1 ] || { echo "usage: nightly-after.sh BRANCH" >&2; exit 64; }
if [ -z "${RTD_MAC_RESULTS:-}" ]; then echo "nightly-after: set RTD_MAC_RESULTS to the results repository mac-job copies into (the path is not kept in the repository)." >&2; exit 64; fi
if [ -z "${RTD_NO_MESSAGE:-}" ] && [ -z "${RTD_COORDINATOR:-}" ]; then echo "nightly-after: set RTD_COORDINATOR (or RTD_NO_MESSAGE=1)." >&2; exit 64; fi
branch="$1"
store="${RTD_SCREEN_STORE:-$HOME/rtd-screen/findings.json}"
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
git --git-dir="$RTD_MAC_RESULTS" archive "refs/heads/$branch" nightly-results | tar -x -C "$work"
out="$HOME/rtd-screen/last"; mkdir -p "$out"
# The store lives here, not on the Mac, so re-summarise the collected pack with it before listing:
# summary.json then counts quiet groups apart from new ones (#1179). Fall back to the pack as made.
pack="$work/nightly-results"
if node "$(dirname "$0")/nightly.mjs" --from-pack "$work/nightly-results" --store "$store" --out "$out/nightly" >"$out/nightly.log" 2>&1; then
  pack="$out/nightly"
fi
line="$(node "$(dirname "$0")/findings-list.mjs" --input "$pack/nightly.json" --store "$store" --out "$out")"
rm -rf "$out/crops"; cp -R "$work/nightly-results/crops" "$out/" 2>/dev/null || true
echo "$line"
case "$line" in
  0\ new*) ;;
  *) [ -n "${RTD_NO_MESSAGE:-}" ] || ao send --session "$RTD_COORDINATOR" --message "Screen checks, $line. The new faults are in $out/new.md (pictures in $out/crops/); the rest are in $out/standing.md. To quiet one: node qa/screen/findings-list.mjs --store $store --quiet ID --reason TEXT." ;;
esac
