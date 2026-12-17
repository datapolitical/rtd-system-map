#!/usr/bin/env bash
# #331 shared-copy bus-list/street-name snapping: the own-build evidence.
# Runs as a queue job (mac-job, engine command) on a runner that already has the
# live build unpacked into public/; build:sheets redraws it with this branch's code,
# then the plan is checked and the shared copies are read numerically.
set -euo pipefail
npm ci
npm run build:sheets
npm run check:plan
node --test test/sheets.test.mjs
node qa/331-shared-copy-snap/dump.mjs
