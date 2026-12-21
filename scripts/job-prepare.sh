#!/usr/bin/env bash
# job-prepare: make sure the built map data exists before a job screenshots
# or journeys it. public/data + public/tiles are gitignored build output
# (DESIGN.md Rule 2: rebuilt, never committed), so a fresh worktree has
# tracked files only and the map draws blank bands. Idempotent: reuse the
# build on disk when it is there; otherwise build it (which also recuts
# tiles/poster from RTD's current data via build:data).
set -euo pipefail
cd "$(dirname "$0")/.."
# A branch merged from main can carry a stale or conflicted generated coverage
# page. Regenerate it before anything reuses this checkout, so checks and the
# job's own commit see a valid page instead of a fingerprint duplicate.
bash scripts/regen-coverage.sh
# index.html carries the last deploy's #poster stamp while public/tiles is
# this checkout's build: strip a stamp that names archives not on disk, or
# every tile read fails ("wrong magic") and the map draws no transit.
node scripts/prepare-page.mjs
if [ -f public/data/directory.json ] && [ -f public/tiles/archives.json ] && ls public/tiles/*.pmtiles >/dev/null 2>&1; then
  echo "job-prepare: built data present (public/data/directory.json, public/tiles) — reusing"
  exit 0
fi
echo "job-prepare: built data missing (fresh worktree) — running npm run build:data"
[ -d node_modules ] || npm ci --ignore-scripts --no-audit --no-fund
npm run build:data
[ -f public/data/directory.json ] || { echo "job-prepare: build:data finished but public/data/directory.json is still missing" >&2; exit 1; }
[ -f public/tiles/archives.json ] || { echo "job-prepare: build:data finished but public/tiles/archives.json is missing" >&2; exit 1; }
node -e 'const d = JSON.parse(require("fs").readFileSync("public/tiles/archives.json", "utf8")); if (!Array.isArray(d.archives) || !d.archives.length) throw new Error("no archives")' \
  || { echo "job-prepare: build:data finished but public/tiles/archives.json is not a valid manifest" >&2; exit 1; }
ls public/tiles/*.pmtiles >/dev/null 2>&1 || { echo "job-prepare: build:data finished but no public/tiles/*.pmtiles" >&2; exit 1; }
echo "job-prepare: built data ready"
