#!/usr/bin/env bash
# Job brief for the #114 residuals captures. Runs in the job worktree (the
# runner cd's there before running this), but resolve the root explicitly so a
# copied brief in the job folder still finds the repo.
set -euo pipefail
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"
# Reuse the unpacked live-build data/tiles; build only if absent.
bash scripts/job-prepare.sh
# Unit tests first: the filter/style changes must not break the existing suite.
npm test
# Recut the loose tile folders to this branch's drawing zooms (the copied
# index.html keeps its old archive stamp, so captures read ?tiles=loose). If the
# smooth-zoom drawings are absent, redraw the sheets from the data first.
if [ ! -f public/data/sheet-1.5.geojson ]; then
  node scripts/sheets.mjs
fi
node scripts/tiles.mjs
export CHECK_COMMIT="$(git rev-parse HEAD)"
node qa/114-residuals/capture.mjs
# The Mac command runner does not auto-commit; commit the PNGs/manifest so mini
# can pull the branch. One-off identity so no worktree config is written.
git add -A qa/114-residuals
git -c user.name="mac-job" -c user.email="mac-job@localhost" commit -q -m "Refs #114: captures (19/40/41/46)" || true
