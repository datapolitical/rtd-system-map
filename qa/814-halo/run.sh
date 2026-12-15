#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
bash scripts/job-prepare.sh
[ -f public/data/sheet-1.5.geojson ] || node scripts/sheets.mjs
node scripts/tiles.mjs
export PORT=8788
start_server() {
  npx wrangler pages dev public --port "$PORT" --inspector-port 0 > "/tmp/wrangler-814-$1.log" 2>&1 &
  DEV=$!
  for _ in $(seq 1 60); do curl -fs "http://127.0.0.1:$PORT/data/meta.json" >/dev/null 2>&1 && break; sleep 2; done
  curl -fs "http://127.0.0.1:$PORT/data/meta.json" >/dev/null || { cat "/tmp/wrangler-814-$1.log"; exit 1; }
}
trap 'kill "${DEV:-}" 2>/dev/null || true' EXIT
if [ -n "${ONLY:-}" ]; then
  start_server "$ONLY"
  echo "HEAD=$(git rev-parse HEAD) halo ($ONLY):"; grep -n "bridge-under" -A2 public/js/sheets/style.js | head -3
  node qa/814-halo/capture.mjs "$ONLY" "http://127.0.0.1:$PORT"
  kill "$DEV" 2>/dev/null || true
  python3 qa/814-halo/count.py
  md5sum qa/814-halo/"$ONLY"/*.png
  git add -A qa/814-halo
  git -c user.name="mac-job" -c user.email="mac-job@localhost" commit -q -m "Refs #814: halo $ONLY captures" || true
  ls -lh qa/814-halo/"$ONLY"
  exit 0
fi
start_server after
echo "HEAD=$(git rev-parse HEAD) halo (after, expect 1.6):"; grep -n "bridge-under" -A2 public/js/sheets/style.js | head -3
node qa/814-halo/capture.mjs after "http://127.0.0.1:$PORT"
kill "$DEV" 2>/dev/null || true; sleep 2
git show 824268e7^:public/js/sheets/style.js > public/js/sheets/style.js
start_server before
echo "halo (before, expect 5):"; grep -n "bridge-under" -A2 public/js/sheets/style.js | head -3
curl -fs "http://127.0.0.1:$PORT/js/sheets/style.js" | grep -n "bridge-under" -A2 | head -3
node qa/814-halo/capture.mjs before "http://127.0.0.1:$PORT"
kill "$DEV" 2>/dev/null || true
git checkout -- public/js/sheets/style.js
python3 qa/814-halo/count.py
md5sum qa/814-halo/after/*.png qa/814-halo/before/*.png
git add -A qa/814-halo
git -c user.name="mac-job" -c user.email="mac-job@localhost" commit -q -m "Refs #814: halo before/after captures" || true
ls -lh qa/814-halo/before qa/814-halo/after
