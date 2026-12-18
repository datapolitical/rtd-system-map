#!/usr/bin/env bash
# #879 badge-rim real-pixel evidence, run as a mac-job command job.
#
# The old captures in qa/badge-contrast never drew the map: they passed the
# camera as query parameters the app ignores, so every PNG was the same empty
# base. This run prepares the built data, serves the site with wrangler, and
# runs qa/badge-contrast/capture.mjs twice on the same targets:
#   before — public/js/sheets/style.js from the parent of the commit that
#            introduced badgeRim (the old rim = ground on non-cased letters);
#   after  — this branch's style.js (badgeRim).
# Each phase restarts the server so the swapped style.js is what the page
# loads; the capture fails on transit=0 and measures rim-vs-ground contrast on
# the PNG pixels. Outputs (PNGs, 3x crops, results.json) land in
# qa/badge-contrast/, which the job commits.
set -euo pipefail
cd "${GITHUB_WORKSPACE:-$(git rev-parse --show-toplevel)}"
export PORT="${PORT:-8788}"

bash scripts/job-prepare.sh

# The branch's style, and the pre-change style from the parent of the commit
# that introduced badgeRim (full history is fetched by the job workflow).
AFTER=/tmp/badge-style-after.js
BEFORE=/tmp/badge-style-before.js
cp public/js/sheets/style.js "$AFTER"
CHANGE=$(git log -S'c.badgeRim =' --format=%H -- public/js/sheets/style.js | tail -1)
[ -n "$CHANGE" ] || { echo "no style.js commit introducing c.badgeRim found" >&2; exit 1; }
echo "badgeRim change commit: $CHANGE"
git show "$CHANGE^:public/js/sheets/style.js" > "$BEFORE"
if grep -q "c.badgeRim" "$BEFORE"; then echo "before style unexpectedly mentions c.badgeRim" >&2; exit 1; fi
grep -q "c.badgeRim" "$AFTER" || { echo "after style does not mention c.badgeRim" >&2; exit 1; }

rm -f qa/badge-contrast/results.json qa/badge-contrast/before-*.png qa/badge-contrast/after-*.png

DEV=
PAGE=public/index.html
ORIGINAL_PAGE=/tmp/badge-index-original.html
cleanup() {
  if [ -n "$DEV" ]; then kill "$DEV" 2>/dev/null || true; fi
  # Never leave the stripped stamps or the swapped style behind for the job's commit.
  [ -f "$ORIGINAL_PAGE" ] && cp "$ORIGINAL_PAGE" "$PAGE"
}
trap cleanup EXIT

# public/index.html is tracked with the archive list and opening ranges stamped by an old
# build (scripts/poster.mjs rewrites it at deploy time), and the live build unpacked here
# carries only data/poster/tiles/vendor, not the page. The head script trusts the stamp and
# asks for archives this build no longer has ("Wrong magic number for PMTiles archive").
# scripts/lib/page-stamp.mjs (#884) strips a stamp that does not match the archives on disk;
# the page then falls back to this build's archives.json. Restored afterwards.
cp "$PAGE" "$ORIGINAL_PAGE"
node --input-type=module -e "
import { readFileSync, writeFileSync } from 'node:fs';
import { prepareStamp } from './scripts/lib/page-stamp.mjs';
const page = '$PAGE';
const archives = JSON.parse(readFileSync('public/tiles/archives.json', 'utf8')).archives ?? [];
const { html, stale } = prepareStamp(readFileSync(page, 'utf8'), archives, { label: 'badge-contrast' });
if (!stale) console.log('badge-contrast: #poster stamp matches this build (or is absent)');
writeFileSync(page, html);
"

run_phase() {
  local phase="$1" src="$2"
  local log="/tmp/wrangler-badge-$phase.log"
  cp "$src" public/js/sheets/style.js
  # The page runs the packed first-frame bundle, which inlines style.js (#587):
  # rebuild it from the swapped style or the page would keep the old one.
  node scripts/bundle-first.mjs
  npx wrangler pages dev public --port "$PORT" --inspector-port 0 > "$log" 2>&1 &
  DEV=$!
  local up=0
  for _ in $(seq 1 60); do
    if curl -fs "http://127.0.0.1:$PORT/data/meta.json" >/dev/null 2>&1; then up=1; break; fi
    sleep 2
  done
  if [ "$up" != 1 ]; then tail -40 "$log" >&2; return 1; fi
  echo "site up on $PORT ($phase)"
  PHASE="$phase" CAPTURE_URL="http://127.0.0.1:$PORT" node qa/badge-contrast/capture.mjs
  kill "$DEV" 2>/dev/null || true
  wait "$DEV" 2>/dev/null || true
  DEV=
  sleep 1
}

run_phase before "$BEFORE"
run_phase after "$AFTER"

# The branch's style.js and its committed first-frame bundle must be back and identical to the checkout.
cp "$AFTER" public/js/sheets/style.js
cp "$ORIGINAL_PAGE" "$PAGE"
node scripts/bundle-first.mjs
for f in public/js/sheets/style.js public/js/sheets/first.js public/index.html; do
  git diff --quiet -- "$f" || { echo "$f changed by the capture run" >&2; git diff --stat -- "$f"; exit 1; }
done

node --test test/letter-badges.test.mjs
ls -la qa/badge-contrast | head -80
