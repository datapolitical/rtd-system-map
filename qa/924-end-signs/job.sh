#!/usr/bin/env bash
# #924: run the sheets unit tests, capture the whole district and the named ends
# BEFORE (mini's public build, made from main) and AFTER rebuilding the sheets
# with the fix, so the two can be compared picture by picture.
set -uo pipefail
# The queue runs this with `bash -e`: keep going after a failing step so the
# captures and the build still run, and each step's code is printed.
set +e
# mac-job runs this script from the checkout root (it sends its text, not the path).
cd "${GITHUB_WORKSPACE:-$PWD}"
export PORT=18788
BASE="http://localhost:$PORT"

echo "== unit: sheets"
node --test test/sheets.test.mjs
echo "unit rc=$?"

start_server() {
  node scripts/dev.mjs site > server.log 2>&1 &
  SERVER=$!
  for _ in $(seq 1 240); do
    if curl -sf -o /dev/null "$BASE/"; then echo "server up on $PORT"; return 0; fi
    if ! kill -0 "$SERVER" 2>/dev/null; then break; fi
    sleep 1
  done
  echo "server failed to start"; tail -40 server.log; return 1
}
stop_server() { kill "$SERVER" 2>/dev/null; wait "$SERVER" 2>/dev/null; rm -f server.log; }

# BEFORE: the public build streamed from mini was made by main's code, without the fix.
if start_server; then
  node qa/924-end-signs/probe.mjs --tag before --base "$BASE"
  echo "before rc=$?"
  stop_server
fi

echo "== build:sheets"
npm run build:sheets
echo "build rc=$?"

# AFTER: the same views from the sheets this branch drew.
if start_server; then
  node qa/924-end-signs/probe.mjs --tag after --base "$BASE"
  echo "after rc=$?"
  stop_server
fi

echo "== files"
git status --porcelain | head -40
