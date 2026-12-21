#!/usr/bin/env bash
# #1076 after-measurement on the Mac's real GPU. Not part of the map; run by a job.
set -euo pipefail
cd "$(dirname "$0")/../.."
bash scripts/job-prepare.sh
PORT=8794 node qa/1065-names-off-chrome/measure.mjs --out qa/1065-names-off-chrome/after
node --input-type=module -e '
import fs from "node:fs";
const d = JSON.parse(fs.readFileSync("qa/1065-names-off-chrome/after/raw.json", "utf8"));
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
for (const r of d.runs) {
  const gs = r.gestures.filter((g) => g.filters);
  const names = gs.map((g) => g.filters.reduce((a, b) => a + b.ms, 0) + g.queryMs.reduce((a, b) => a + b.ms, 0) + g.forMs.reduce((a, b) => a + b.ms, 0));
  console.log(r.theme, r.arm, "gestures", gs.length, "filters median", med(gs.map((g) => g.filters.length)), "names median", med(names).toFixed(2), "placements median", med(gs.map((g) => g.placements)), "over50", gs.reduce((a, g) => a + g.over50, 0));
}
'
