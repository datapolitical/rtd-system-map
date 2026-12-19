# Font and glyph downloads on a first visit (#969)

Status: **measurement and options; no site code changed.** The issue's body
could not be read in this job (`gh` is unauthenticated here: HTTP 401), so its
own done-when is unknown; this folder carries what a decision needs. Nothing
below is a release claim.

## Where the title's numbers come from

The title names 86 KB and ~700 ms. The 2026-12-18 live load report,
`qa/live-load-1218/REPORT.md`, measured to `rtd:load` on the live site:
**glyphs 45.6 KB (3 files) + font 39 KB (1 file) = 84.6 KB** (86 KB rounded),
on the same strict-4G profile (1.6 Mbps, 150 ms RTT). That report is the
likely source.

## What was measured here

The local build of this worktree (base `9b8b652`), rebuilt from the data on
disk with `npm run build:sheets` so poster stamps, packed tiles and glyphs all
match. Served by `serve.mjs` (this folder): a static server that answers
Range requests (pmtiles) and brotli-compresses protobuf and text as Cloudflare
does. `measure.mjs` loads it in Chromium at 390x844, deviceScaleFactor 2,
mobile + touch, CPU throttled 4x, CDP "Fast 4G" (1.6 Mbps down / 750 Kbps up /
150 ms RTT), a fresh context per run (cold cache, service worker allowed), in
light and dark. Bytes are CDP `encodedDataLength` and times are the page's own
`rtd:` marks, cut at `rtd:load` (the opening sheet drawn), as in the live
report.

Three variants of `public/index.html` were measured, everything else the same:

- **base** - as committed: the head warms glyph `0-255` for Overpass Medium,
  SemiBold and ExtraBold after MapLibre lands, and the UI font swaps in at the
  same gate (`.fonts-ready`).
- **A** - the same, but the head warms only Medium and SemiBold; ExtraBold is
  left to the map.
- **B** - A's warm list, and `.fonts-ready` (the UI font fetch) waits for the
  first drawn sheet (`sheetsready`) instead of the MapLibre gate.

## Results (medians; 2 runs of base, 3 of A and B per theme)

| Variant | Font+glyph bytes to ready | Font+glyph span | Map ready (light / dark) |
|---|---:|---|---|
| base | **75 KB** (glyphs 36.6 + font 38.7) | 3.1 s - 3.9 s | 6.48 / 6.44 s |
| A | 75 KB (glyphs 36.6 + font 38.7) | 3.1 s - 5.6 s | 6.57 / 6.65 s |
| B | **37 KB** (glyphs 36.6 only) | 3.2 s - 5.4 s | 6.51 / 6.65 s |

Whole page to ready: 690-701 KB (base), 690-693 KB (A), 651-654 KB (B).
Raw runs: `b2-base-*.json`, `b2-A-*.json`, `b2-B-*.json`.

## What the numbers say

1. **The three warmed fonts are not over-fetching.** When ExtraBold is not
   warmed (A), the map fetches it itself at about 4.9 s, before ready, because
   the opening drawing letters with it (rail letters and route numbers). So
   dropping it saves no bytes; it moves 12.6 KB from the pre-map window into
   the map's own busy window, and ready was not better (slightly worse in
   these runs, within the run-to-run spread).
2. **The UI font is the only cuttable item, and cutting it buys bytes, not
   time.** In B it is no longer fetched before ready, so the font+glyph bytes
   to ready halve (75 to 37 KB, and whole-page to ready 690 to 651 KB). Ready
   time did not improve (6.60 vs 6.47 s median across themes; the runs
   overlap), because the font was never on the map's critical path. The cost
   is visible: the chrome stays in the phone's own font until about half a
   second after the sheet appears, instead of swapping in about 2.5 s before
   it.
3. **Glyphs are already subset.** Built from data, each `0-255` file is
   38-40 KB raw (about 12 KB brotli at q11), the #882 label-character subset
   in effect. The 45.6 KB edge total in the live report cannot be compared
   like for like with a local server's compression, so no claim is made about
   the deployed files.

## Options for the remaining 39 KB (the UI font)

- **Defer it to the first drawn sheet (B).** Measured above: -39 KB before
  ready, no ready-time gain, the swap about half a second later. It needs
  Chris's okay for the later swap; the patch is small (move the
  `.fonts-ready` class add to a `sheetsready` listener).
- **Subset the font to the interface's characters.** Invisible and the
  bigger cut, but the repo has no font-subsetting tool (no `pyftsubset`,
  `fontTools`, `woff2_compress`, or npm package is installed here), and adding
  one is its own change.
- **Leave it.** The current order is what #587/#589 measured: MapLibre first,
  then glyphs and the font, with the font swapped in from the phone's own
  font.

No option above is a verified fix for #969, because the issue's done-when is
unknown. None was shipped as a change.

## Reproduce

```sh
npm run build:sheets                 # once, from the data on disk
node qa/969-font-glyph/serve.mjs 8790 &
node qa/969-font-glyph/measure.mjs --runs=3 --theme=light \
  --out=qa/969-font-glyph/b2-base-light.json --shots=qa/969-font-glyph/shots/base
```

`early-reads.mjs` is the instrumentation that showed which warmed glyph files
the map actually reads through its `early` protocol handoff.

## Pictures

`shots/base/*.png` and `shots/B/*.png`: the opening sheet at ready, light and
dark, for the base and B variants. The map drawing is the same; the chrome's
font is what differs (a screenshot waits for fonts, so the transient swap
window itself is not pictured).
