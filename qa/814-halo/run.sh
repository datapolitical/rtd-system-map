#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
bash scripts/job-prepare.sh
export PORT=8788
npx wrangler pages dev public --port "$PORT" --inspector-port 0 > /tmp/wrangler-814.log 2>&1 &
DEV=$!; trap 'kill "$DEV" 2>/dev/null || true' EXIT
for _ in $(seq 1 60); do curl -fs "http://127.0.0.1:$PORT/data/meta.json" >/dev/null 2>&1 && break; sleep 2; done
curl -fs "http://127.0.0.1:$PORT/data/meta.json" >/dev/null || { cat /tmp/wrangler-814.log; exit 1; }
echo "HEAD=$(git rev-parse HEAD) halo:"; grep -n "bridge-under" -A2 public/js/sheets/style.js | head
node qa/814-halo/capture.mjs after "http://127.0.0.1:$PORT"
# BEFORE: pre-fix style.js from 824268e7^ (+5 halo), same data/tiles
git show 824268e7^:public/js/sheets/style.js > public/js/sheets/style.js
grep -n "bridge-under" -A2 public/js/sheets/style.js | head
node qa/814-halo/capture.mjs before "http://127.0.0.1:$PORT"
git checkout -- public/js/sheets/style.js
python3 - <<'PY'
from PIL import Image
import os,collections
for root,_,fs in os.walk('qa/814-halo'):
 for f in sorted(fs):
  if f.endswith('.png'):
   p=os.path.join(root,f); im=Image.open(p).convert('RGB'); cols=im.getcolors(maxcolors=1000000) or []
   # transit pixels: saturated or strong non-grey colors
   sat=sum(n for n,c in cols if max(c)-min(c)>60)
   print(p, im.size, 'saturated_px', sat, 'distinct', len(cols))
PY
git add -A qa/814-halo
git -c user.name="mac-job" -c user.email="mac-job@localhost" commit -q -m "Refs #814: halo before/after captures" || true
ls -lh qa/814-halo/before qa/814-halo/after
