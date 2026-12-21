# 2026-12-20: a tile rebuild publishes one complete build at a time

Issue #1041. A capture job that ran `npm run build:sheets` and then served
through `npm run dev` occasionally read HTML from `/tiles/archives.json`, or
drew no transit with a burst of console errors. Three preambles explained it:

- `wrangler pages dev` (like Cloudflare Pages) answers any missing file with
  the front page and HTTP 200, so a missing manifest or archive is not a 404.
- `pack-tiles.mjs` deleted every `.pmtiles` and `archives.json` before writing
  the new ones, and `scripts/tiles.mjs` removed the whole `public/tiles`
  folder before recutting. A server already serving that folder could answer
  from the empty window.
- `build:sheets` ends with `pack-tiles --remove-loose`, but the stale-tile
  check only accepted loose tile folders, so `dev.mjs` always recut after a
  pack (opening that window on every job).
- A job killed `npm run dev`'s `npm` PID, which left `wrangler` holding port
  8788; the next phase's `/` health check passed on the old server while the
  new one recut.

Decision: tile publishing is atomic for a running server. `packTiles` writes
new content-hashed archives beside the old ones, swaps `archives.json` with a
rename, and only then removes archives the new manifest no longer names; it
refuses to pack when no loose tile folders exist. `tiles.mjs` clears only
loose folders, keeping the previous manifest and archives until the swap.
`tileZoomProblems` reads zooms from packed manifests too, so a packed build is
not stale. `dev.mjs` and `job-prepare.sh` refuse to serve a missing or invalid
manifest, and `preparePage` throws on corrupt manifest JSON rather than
leaving a stale stamp. The documented QA preamble runs `node scripts/dev.mjs`
directly (so the recorded PID stops `wrangler`) and waits for
`/tiles/archives.json` to parse with archives.

Not changed: the assertion bar. Captures still fail when transit is not drawn;
they now print the full console error text and location, and the sheet id
field is `drawingSheet` (it was `drawingOnScreen`, which read like a count).

Evidence: `test/pmtiles-pack.test.mjs` (atomic swap, old-archive cleanup,
empty pack refusal), `test/tile-zooms-check.test.mjs` (packed build accepted,
extra/missing packed zoom rejected), `test/prepare-page.test.mjs` (corrupt
manifest fails loudly).
