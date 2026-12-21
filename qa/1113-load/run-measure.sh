#!/bin/bash
# #1113: before/after load on the Mac GPU, serving the local build with byte ranges.
# "after" is this branch; "before" is main's index.html (only that file differs).
set -u
OUT=qa/1113-load
MAIN_SHA=3d8ad137303b93eb400f325549489073a38f15c9
PORT=${PORT:-8788}
SERVE=
busy() { lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }
while busy "$PORT"; do PORT=$((PORT + 1)); done   # never kill what holds a port: another job may own it
echo "measuring on port $PORT"
serve() { node qa/perf/serve-range.mjs public "$PORT" > "$OUT/serve.log" 2>&1 & SERVE=$!; sleep 2; }
stop() { if [ -n "$SERVE" ]; then kill "$SERVE" 2>/dev/null; wait "$SERVE" 2>/dev/null; SERVE=; fi; }
stamp() { node scripts/poster.mjs "http://127.0.0.1:$PORT/" > "$OUT/stamp-$1.log" 2>&1; echo "stamp $1 exit $?"; }
visit() { # $1 label, rest = measure-visit flags
  local L=$1; shift
  OUT_NAME=$L.json RTD_SITE_URL=http://127.0.0.1:$PORT node "$OUT/measure-visit.mjs" "$@" > "$OUT/$L.log" 2>&1
  echo "visit $L exit $?"
}
slow() { # $1 label
  local L=$1
  node qa/1067-slow-zoom/measure-1056.mjs --url "http://127.0.0.1:$PORT" --out "$OUT/$L-slow-zoom" --profiles slow4g --themes light,dark > "$OUT/$L-slow-zoom.log" 2>&1
  echo "slow zoom $L exit $?"
  node qa/1067-slow-zoom/measure.mjs --url "http://127.0.0.1:$PORT" --out "$OUT/$L-slow-waterfall" --profiles slow4g --themes light,dark > "$OUT/$L-slow-waterfall.log" 2>&1
  echo "slow waterfall $L exit $?"
}
summary() {
  node -e '
const fs = require("fs");
const median = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
for (const label of ["before-typical", "after-typical", "before-fast4g", "after-fast4g"]) {
  const f = `qa/1113-load/${label}.json`;
  if (!fs.existsSync(f)) continue;
  const r = JSON.parse(fs.readFileSync(f));
  for (const theme of ["light", "dark"]) {
    const runs = r.cases[`${theme}-first`] || [];
    const ready = runs.map((x) => x.readyMs), mm = runs.map((x) => x.marks["map-made"]);
    const tiles = runs.map((x) => x.waterfall.filter((w) => w.cat === "tiles" && w.e != null && w.e > x.marks["map-made"]).length);
    const ret = (r.cases[`${theme}-return`] || []).map((x) => x.readyMs);
    const retKb = (r.cases[`${theme}-return`] || []).map((x) => x.requestsToReady?.kb);
    console.log(`${label} ${theme}: ready ${median(ready)} [${Math.min(...ready)}-${Math.max(...ready)}] map-made ${median(mm)} tiles-after ${median(tiles)} | return ${median(ret)} KB ${median(retKb)}`);
  }
}'
}
mkdir -p "$OUT"
serve
# ---- after (this branch) ----
stamp after
visit pilot-after --pilot --typical
# ---- before (main's index.html) ----
git show "$MAIN_SHA:public/index.html" > public/index.html
stamp before
visit pilot-before --pilot --typical
# ---- full runs: before, then after, same server and machine ----
visit before-typical --typical
visit before-fast4g
slow before
git checkout -- public/index.html
stamp after
visit after-typical --typical
visit after-fast4g
slow after
stop
git checkout -- public/index.html public/data/programs.json 2>/dev/null
summary | tee "$OUT/summary.txt"
git status --short | head -20
