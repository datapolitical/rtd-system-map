#!/usr/bin/env bash
# #949: before/after captures of the wide city names, run as a mac-job command
# job on GitHub (no headless browser on mini).
#
#   qa/949-cities/run.sh
#
# The job starts from the live build's public/data and public/tiles, which have
# no basenames plan: that is what riders see now, so it is the "before".
# "After" builds the plan and bakes it into the ground tiles with this branch's
# code. Both sets use this branch's style.
set -euo pipefail
cd "${GITHUB_WORKSPACE:-$(dirname "$0")/../..}"

archives() {
  node -e "
const fs = require('fs');
const a = JSON.parse(fs.readFileSync('public/tiles/archives.json', 'utf8'));
const missing = a.archives.filter((e) => !fs.existsSync('public/tiles/' + e.file));
console.log('archives', a.archives.length, 'missing', missing.length, missing.slice(0, 6).map((m) => m.file).join(' '));
if (missing.length) process.exit(1);
"
}

rm -f public/data/basenames.json
node scripts/tiles.mjs
archives
node qa/949-cities/capture.mjs before || echo "before capture failed; continuing to after"

npm run build:basenames
node scripts/tiles.mjs
archives
node qa/949-cities/capture.mjs after
