#!/usr/bin/env bash
# #331 route-end plan: own-build after-captures (after-run-own.sh), the planned ends of
# route 15 and line A, and the plan tests on the built data; commits all at the end.
npx playwright install chromium >/dev/null 2>&1 || true
set -uo pipefail
bash qa/331-route-ends/after-run-own.sh
OUT=qa/331-route-ends/after
node -e "const f=require('./public/data/route-ends.json');const p=JSON.parse(require('fs').readFileSync('public/data/lettering-plan.json','utf8'));console.log(JSON.stringify({'bus:15':f.routes['bus:15'],'rail:A':f.routes['rail:A'],labels:p.labels.filter(l=>l.kind==='route-end'&&/^route-end:(bus:15|rail:A):/.test(l.id))},null,1))" > "$OUT/planned-ends-15-A.json" 2>&1
node --test test/route-end-plan.test.mjs test/lettering-plan.test.mjs test/sheets-route-ends.test.mjs > "$OUT/test-built.txt" 2>&1; echo "tests on built data exit: $?" | tee -a "$OUT/build.txt"
git add -A qa/331-route-ends
git -c user.name="mac-job" -c user.email="mac-job@localhost" commit -q -m "Refs #331: route-end plan after-captures, planned ends and tests on built data" || true
tail -40 "$OUT/check-plan.txt"; cat "$OUT/build.txt"; grep -E '^# (pass|fail)' "$OUT/test-built.txt"
