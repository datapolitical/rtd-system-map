#!/usr/bin/env bash
# #949: before/after captures of the wide city names, run as a mac-job command
# job on GitHub (no headless browser on mini).
#
#   qa/949-cities/run.sh
#
# The job starts from the live build's public/data and public/tiles, which have
# no basenames plan: that is what riders see now, so it is captured unchanged
# as the "before". "After" builds the plan and bakes it into the ground tiles
# with this branch's code, then strips #poster's stale archive stamp so the page
# reads the rebuilt archives.json. Both sets use this branch's style.
set -euo pipefail
cd "${GITHUB_WORKSPACE:-$(dirname "$0")/../..}"

# The stamp names the live build's archives; after a rebuild it is stale. The
# captures strip it and the job restores it, so nothing is committed.
trap 'git checkout -- public/index.html 2>/dev/null || true' EXIT

node qa/949-cities/capture.mjs before

npm run build:basenames
node scripts/tiles.mjs
node --input-type=module -e "
import { readFile, writeFile } from 'node:fs/promises';
import { prepareStamp } from './scripts/lib/page-stamp.mjs';
const html = await readFile('public/index.html', 'utf8');
const archives = JSON.parse(await readFile('public/tiles/archives.json', 'utf8')).archives;
const out = prepareStamp(html, archives, { label: 'qa/949-cities' });
await writeFile('public/index.html', out.html);
"
node qa/949-cities/capture.mjs after
