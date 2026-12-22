#!/bin/bash
# #1113 after deploy: the same measurement on the LIVE site, plus its build.
#   RTD_SITE_URL=https://rtd-system-map.pages.dev/ bash qa/1113-load/run-live-measure.sh [typical|rest|all]
# Each block commits, so a timeout keeps what finished on the job branch.
set -u
STEP=${1:-all}
OUT=qa/1113-load
: "${RTD_SITE_URL:?set RTD_SITE_URL to the live site}"
mkdir -p "$OUT"
run_limited() { # seconds command...
  local secs=$1; shift
  "$@" & local pid=$!
  ( sleep "$secs"; kill -TERM "$pid" 2>/dev/null ) & local watcher=$!
  wait "$pid"; local rc=$?
  kill "$watcher" 2>/dev/null
  return $rc
}
save() { git add qa/1113-load >/dev/null 2>&1; git commit -q -m "qa(1113): live $1" >/dev/null 2>&1 && echo "committed live $1" || echo "nothing new for live $1"; }
curl -s --max-time 30 "$RTD_SITE_URL/deploy-manifest.json" > "$OUT/live-deploy-manifest.json"
echo "live build: $(tr -d '\n' < "$OUT/live-deploy-manifest.json" | head -c 300)"
case "$STEP" in
  typical|all)
    OUT_NAME=live-typical.json run_limited 1500 node "$OUT/measure-visit.mjs" --typical > "$OUT/live-typical.log" 2>&1; echo "live typical exit $?"
    save typical ;;
esac
case "$STEP" in
  rest|all)
    OUT_NAME=live-fast4g.json run_limited 1500 node "$OUT/measure-visit.mjs" > "$OUT/live-fast4g.log" 2>&1; echo "live fast4g exit $?"
    save fast4g
    run_limited 600 node qa/1067-slow-zoom/measure-1056.mjs --url "$RTD_SITE_URL" --out "$OUT/live-slow-zoom" --profiles slow4g --themes light,dark > "$OUT/live-slow-zoom.log" 2>&1; echo "live slow zoom exit $?"
    run_limited 600 node qa/1067-slow-zoom/measure.mjs --url "$RTD_SITE_URL" --out "$OUT/live-slow-waterfall" --profiles slow4g --themes light,dark > "$OUT/live-slow-waterfall.log" 2>&1; echo "live slow waterfall exit $?"
    save slow ;;
esac
node -e '
const fs = require("fs");
const median = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
for (const label of ["live-typical", "live-fast4g"]) {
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
}' | tee "$OUT/live-summary-${STEP}.txt"
save "summary $STEP"
