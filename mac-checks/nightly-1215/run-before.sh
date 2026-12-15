#!/usr/bin/env bash
set -uo pipefail
bash scripts/job-prepare.sh || exit 1
(npm run dev > /tmp/dev.log 2>&1 & echo $! > /tmp/dev.pid)
for i in $(seq 1 60); do curl -fsS http://127.0.0.1:8788/ >/dev/null 2>&1 && break; sleep 2; done
node mac-checks/nightly-1215/cap.mjs qa/.scratch/nightly-1215 before
rc=$?
kill $(cat /tmp/dev.pid) 2>/dev/null
python3 -c "
import json,sys
r=json.load(open('qa/.scratch/nightly-1215/probe-before.json'))
dark=[x for x in r if x['theme']=='dark'][0]
print('dark rendered:', list(dark['probe']['rendered'].keys()))
print('dark layers:', dark['probe']['layers'])
print('transit rail features:', dark['probe']['transit'])
sys.exit(3 if dark['probe']['transit']<=0 else 0)
"
echo "GATE capture_rc=$rc"
ls qa/.scratch/nightly-1215/
