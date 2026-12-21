#!/usr/bin/env bash
# #1076 screen check: the pin views that hold the 13 judged overlaps, with the held
# names drawn by feature-state. Not part of the map; run by a job.
set -euo pipefail
cd "$(dirname "$0")/../.."
bash scripts/job-prepare.sh
PORT=8794 node scripts/dev.mjs site > /tmp/1076-dev.log 2>&1 &
DEV=$!
trap 'kill "$DEV" 2>/dev/null || true' EXIT
for _ in $(seq 1 90); do curl -sf http://127.0.0.1:8794/ >/dev/null 2>&1 && break; sleep 2; done
npm run check:screen -- --url http://127.0.0.1:8794 --set pins --only p05,p06 --out qa/1065-names-off-chrome/screen
node qa/1065-names-off-chrome/overlaps.mjs --screen qa/1065-names-off-chrome/screen || true
node --input-type=module -e '
import fs from "node:fs";
const d = JSON.parse(fs.readFileSync("qa/1065-names-off-chrome/screen/findings.json", "utf8"));
const f = d.findings ?? [];
const under = f.filter((x) => x.kind === "label-under-control");
console.log("findings", f.length, "label-under-control", under.length);
for (const x of under) console.log("  under", x.drawing, x.target);
const misses = f.filter((x) => x.kind === "name-missing");
console.log("name-missing", misses.length);
for (const x of misses.slice(0, 20)) console.log("  missing", x.drawing, x.target);
'
# Keep the run's records on the job branch so they can be read from mini.
git add -A qa/1065-names-off-chrome/screen qa/1065-names-off-chrome/overlaps qa/1065-names-off-chrome/overlaps.json
git -c user.name=job -c user.email=job@local commit -q -m "qa(1076): pin screen check on the Mac" || true
