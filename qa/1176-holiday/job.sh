#!/usr/bin/env bash
# #1176 capture job (command engine, --place mac).
# Serves this branch's build, captures the station and Live cards on Christmas Day and a
# weekday in English and Spanish, both themes at 390x844, then commits the PNGs so mini
# can pull the branch back. node_modules and public/ come from the Mac runner.
set -u
export PORT=18788
BASE="http://localhost:$PORT"
node scripts/dev.mjs site > server.log 2>&1 &
SERVER=$!
for _ in $(seq 1 240); do
  curl -sf -o /dev/null "$BASE/" && break
  kill -0 "$SERVER" 2>/dev/null || break
  sleep 1
done
if ! curl -sf -o /dev/null "$BASE/"; then echo "server failed to start"; tail -40 server.log; kill "$SERVER" 2>/dev/null; exit 1; fi
node qa/1176-holiday/capture.mjs --url "$BASE"
RC=$?
kill "$SERVER" 2>/dev/null
rm -f server.log
git add -A qa/1176-holiday/captures qa/1176-holiday/capture.mjs qa/1176-holiday/job.sh
git -c user.name="mac-job" -c user.email="mac-job@localhost" commit -m "qa(1176): holiday and weekday captures, English and Spanish, both themes" || true
exit "$RC"
