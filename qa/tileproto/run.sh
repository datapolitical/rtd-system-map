#!/bin/bash
# Prototype measurement: packed-baseline vs packed-prototype vs loose, same build/conditions.
# $1 = variant already prepared by caller steps in this script.
set -u
cd "$(git rev-parse --show-toplevel)" || exit 1
echo "branch=$(git branch --show-current) head=$(git rev-parse HEAD)"
[ -d node_modules ] || npm ci --no-audit --no-fund || exit 1
# Build packed tiles+sheets and restamp the poster (archives + exact opening ranges)
# against a local range server, as in PR707/job 1035.
npm run build:sheets > qa/tileproto/build.log 2>&1 || { tail -30 qa/tileproto/build.log; exit 1; }
PORT=${PORT:-8790}
node qa/perf/serve-range.mjs public $PORT > qa/tileproto/server.log 2>&1 &
SRV=$!
sleep 2
node scripts/poster.mjs "http://127.0.0.1:$PORT/" >> qa/tileproto/build.log 2>&1 || { tail -30 qa/tileproto/build.log; kill $SRV; exit 1; }
kill $SRV 2>/dev/null; sleep 1

run_variant() {
  name=$1; suffix=$2
  MEASURE_SUFFIX="$suffix" node qa/tileproto/measure.mjs --reps 5 --themes light --profiles typical \
    --out "qa/tileproto/raw-$name.json" --shots "qa/tileproto/shots-$name" > "qa/tileproto/log-$name.txt" 2>&1
  echo "$name exit=$?"
  python3 - "qa/tileproto/raw-$name.json" "$name" <<'PY'
import json,sys
def med(xs):
    xs=sorted(x for x in xs if x is not None)
    return xs[(len(xs)-1)//2] if xs else None
d=json.load(open(sys.argv[1])); runs=d.get('runs') or d.get('runsByKey') or []
if isinstance(runs,dict): runs=[r for v in runs.values() for r in (v if isinstance(v,list) else [v])]
def pick(r,*keys):
    for k in keys:
        if isinstance(r,dict) and r.get(k) is not None: return r[k]
    m=r.get('marks') or {}
    for k in keys:
        if m.get(k) is not None: return m[k]
    return None
print(sys.argv[2], 'n=',len(runs),
  'main/med=', med([pick(r,'rtd:main') for r in runs]),
  'load/med=', med([pick(r,'rtd:load') for r in runs]),
  'ready/med=', med([pick(r,'ready','rtd:ready','sheetsready') for r in runs]))
for r in runs[:2]: print(' sample keys:', list(r)[:12], 'marks:', r.get('marks'))
PY
}

# 1) prototype packed (working tree as submitted)
run_variant proto-packed ""
# 2) loose, same stamped build
run_variant loose "?tiles=loose"
# 3) baseline packed: HEAD's index.html, restamped the same way
cp public/index.html qa/tileproto/index-proto.html
git show HEAD:public/index.html > public/index.html
node qa/perf/serve-range.mjs public $PORT > qa/tileproto/server2.log 2>&1 &
SRV=$!; sleep 2
node scripts/poster.mjs "http://127.0.0.1:$PORT/" >> qa/tileproto/build.log 2>&1 || { tail -20 qa/tileproto/build.log; kill $SRV; exit 1; }
kill $SRV 2>/dev/null; sleep 1
run_variant baseline-packed ""
cp qa/tileproto/index-proto.html public/index.html
echo DONE
ls qa/tileproto/shots-proto-packed 2>/dev/null | head -3
