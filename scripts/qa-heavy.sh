#!/usr/bin/env bash
# Run a heavy QA script one at a time on this machine, inside a memory cap.
#
#   scripts/qa-heavy.sh node qa/accuracy.mjs
#   npm run check:accuracy          (the heavy npm scripts already call this)
#
# Why: several workers share one machine, and two QA scripts at once (one used 2.2 GB,
# another a full core) pushed it into swap and took the orchestrator down. This waits its
# turn on a shared lock (flock), then runs the command in a systemd scope capped at
# RTD_QA_MEM (default 3G, swap off) so a runaway script is killed instead of the machine.
#
# Settings (environment):
#   RTD_QA_MEM         memory cap for the scope, default 3G
#   RTD_QA_LOCK        lock file, default /tmp/rtd-qa-heavy.lock (one per machine)
#   RTD_QA_LOCK_WAIT   seconds to wait for the lock, default 3600
#   RTD_QA_NO_LOCK=1   skip the lock;  RTD_QA_NO_SCOPE=1   skip the cap
# Where flock or systemd-run does not exist (macOS), that part is skipped, not an error.
set -u
[ "$#" -gt 0 ] || { echo "usage: qa-heavy.sh COMMAND [ARGS...]" >&2; exit 64; }

MEM="${RTD_QA_MEM:-3G}"
LOCK="${RTD_QA_LOCK:-/tmp/rtd-qa-heavy.lock}"
WAIT="${RTD_QA_LOCK_WAIT:-3600}"
case "$MEM" in
  infinity|[0-9]*[KMGT]) case "$MEM" in *[!0-9KMGTinfity]*) echo "qa-heavy: bad RTD_QA_MEM '$MEM' (use e.g. 3G)" >&2; exit 64;; esac;;
  *) echo "qa-heavy: bad RTD_QA_MEM '$MEM' (use e.g. 3G)" >&2; exit 64;;
esac

if [ -z "${RTD_QA_NO_LOCK:-}" ] && command -v flock >/dev/null 2>&1; then
  exec 9>"$LOCK" || exit 73
  if ! flock -n 9; then
    echo "qa-heavy: another heavy QA script is running; waiting up to ${WAIT}s for $LOCK" >&2
    flock -w "$WAIT" 9 || { echo "qa-heavy: gave up waiting for the lock" >&2; exit 75; }
  fi
fi

# Probe after the lock is held, so waiting workers don't each start a scope.
cmd=("$@")
if [ -z "${RTD_QA_NO_SCOPE:-}" ]; then
  if command -v systemd-run >/dev/null 2>&1 && systemd-run --user --scope --quiet true >/dev/null 2>&1; then
    cmd=(systemd-run --user --scope --quiet -p "MemoryMax=$MEM" -p MemorySwapMax=0 "$@")
  elif command -v systemd-run >/dev/null 2>&1; then
    echo "qa-heavy: WARNING: systemd user scope unavailable; running WITHOUT the $MEM memory cap" >&2
  fi
fi

# Run as a child with the lock fd closed: the lock is held by this wrapper only, so an orphan
# left behind by the command (a browser, a server) can't keep it locked after the command ends.
"${cmd[@]}" 9>&- &
child=$!
trap 'kill -TERM "$child" 2>/dev/null' TERM INT HUP
wait "$child"; rc=$?
if [ "$rc" -eq 143 ] || [ "$rc" -eq 137 ]; then
  echo "qa-heavy: command was killed (exit $rc); if no one stopped it, it passed the $MEM memory cap" >&2
fi
exit "$rc"
