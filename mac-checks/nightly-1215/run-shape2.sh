#!/usr/bin/env bash
set -uo pipefail
bash scripts/job-prepare.sh || exit 1
(npm run dev > /tmp/dev.log 2>&1 & echo $! > /tmp/dev.pid)
for i in $(seq 1 60); do curl -fsS http://127.0.0.1:8788/ >/dev/null 2>&1 && break; sleep 2; done
node mac-checks/nightly-1215/cap-shape.mjs qa/nightly-1215 shape
rc=$?
kill $(cat /tmp/dev.pid) 2>/dev/null
python3 -c "
import json,sys
r=json.load(open('qa/nightly-1215/shape-shape.json'))
print(r)
sys.exit(3 if any(x['transit']<=0 for x in r) else 0)
"
git config user.email qa@local; git config user.name qa; git add -f qa/nightly-1215; git commit -m "qa: nightly-1215 shape captures" || true
ls qa/nightly-1215/
