# #682 retest (job 962): Jefferson CO / Wheat Ridge G chip — after restoring chipHits

Branch tip under test: `dd9e9309` "Fixes #682 (restore chipHits computation lost in rebase)"
(`scripts/lib/sheets.mjs` +18). No code was changed in this job; the only new tracked
files are this folder's evidence.

## 1) `npm test` (run first, on the checkout as delivered)

Result: **1799 tests, 1793 pass, 3 fail, 3 skipped, 0 cancelled** (exit 1).
`ReferenceError` occurs **nowhere** in the log (job 961's failure is gone), and the
#682 test passes in the full run:

- `ok 1568 - on the whole district a name moves or drops where a neighbouring end chip sweeps onto it (#682)`

Actual failures (all 3):

1. `test/pmtiles-pack.test.mjs` (file) — `ERR_MODULE_NOT_FOUND`: cannot find
   `public/vendor/pmtiles.mjs` imported from `public/js/sheets/pmtiles.js`.
2. `test/pmtiles-warm.test.mjs` (file) — same `ERR_MODULE_NOT_FOUND` for
   `public/vendor/pmtiles.mjs`. (The job copy's `public/vendor/` lacked
   `pmtiles.mjs`/`fflate.mjs`; step 2's `vendor.mjs` restores them.)
3. `test/pages.test.mjs:102` — "the front page shows the rail lines drawing in,
   drawn in the page itself, while the map loads": the inline sketch SVG in
   `public/index.html` differs from `scripts/sketch.mjs` output ("run node scripts/sketch.mjs").

The pre-existing W 53rd Ave failure **did not occur** this run:
`ok 654 - real-data carry regression: W 53rd Ave continues from 14 to 16`.

Targeted reruns after `vendor.mjs` had restored the vendor files (diagnosis only,
not a recount of the full run): `test/pmtiles-pack.test.mjs` 5/5 pass,
`test/pmtiles-warm.test.mjs` 5/5 pass, `test/pages.test.mjs` 13/13 pass.

## 2) Redraw from the data on disk

Ran `node scripts/vendor.mjs && node scripts/sheets.mjs && node scripts/tiles.mjs`
(the `build:sheets` redraw steps; `public/data/` is git-ignored build output).
Full log: `redraw.log`. Sheets pass completed (no ReferenceError):

- sheet 0 (zoom 8.75): 291 rail lines, 8 station names (25 placed again for a pick), 36 letters, 890 bus streets
- lettering plan: 12737 labels on 24870 drawings; 0 overlapping label pairs,
  0 unrecorded zoom changes, 0 unexplained station-name side changes, 2 street names lost
- tiles: "Cut 7791 sheet tiles and unpacked 7733 ground tiles into public/tiles; packed 15516 tiles into 24 PMTiles archives"

Sheet-0 Jefferson CO placement, before (job's starting `public/data/sheet-0.geojson`)
→ after redraw (main, non-`alt` name):

- before: anchor `bottom`, offset `[0, -1.991]` (name above its W station, toward the G chip)
- after: anchor `top`, offset `[0, 1.909]` (name below its own W station)

## 3) Screenshots at the rested district zoom

Camera `#8.3738/39.7775/-105.07284`, 390×844 CSS px at deviceScaleFactor 2,
Chromium, served locally on port 8788; the settled map reported zoom 8.3738 and
centre [-105.07284, 39.7775] exactly, in both themes, with **0 console/page errors**
in the final captures (`shoot-full.log`, `shoot-crop.log`).

Caveat on serving mode: with the default (packed) tile mode the page was blank,
because the committed `public/index.html` stamps the old archive names in
`#poster[data-archives]` (e.g. `sheet-0-overview-1dce8589…`) while the recut packed
archives.json names new hashes (`sheet-0-overview-b05faf66…`); wrangler answers the
missing archives with the front page. Captures therefore used the supported
`?tiles=loose` switch (`public/js/sheets/main.js:75`; same precedent as
`qa/597-routenumbers/capture.mjs`) — the loose tiles are cut from the same redrawn
sheets. No tracked file was modified for this.

Files (this folder):

- `light.png`, `dark.png` — full 390×844 (780×1688 px) frames
- `light-crop.png`, `dark-crop.png` — tight crops (370×290 px; CSS clip
  x=40, y=375, w=185, h=145) around Wheat Ridge/Ward Road, the G chip, the W line
  and Jefferson CO

## Verdict: the G chip no longer covers the final O

In both light and dark (full frames and tight crops): "Jefferson CO / Govt-Golden"
sets below its own W station and is fully readable, final **O** included. The orange
**G** chip stays at the east end of the Wheat Ridge/Ward Road line, well north-east
of the Jefferson text, touching none of it. The #682 fix works as drawn in
`qa/682-chip/` (name moves below its station; chip and station unmoved), now with
the restored `chipHits`/`chipCover` computation in place.
