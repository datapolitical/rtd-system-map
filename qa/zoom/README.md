# Continuous zoom checks

`npm run check:zoom -- <build-adapter.mjs> [report.json]` checks the emitted
drawing and lettering without a browser. It requires zooms 8.75 through 16.
It samples every tenth, both endpoints, every arrival, and 0.01 zoom on
each side of every handover within the range. The report lists the actual zooms,
per-rule input counts, coordinates and review cameras. Any finding fails the run.
Pass `--partial` for experiments that cover a narrower range.

Main serves continuous zoom. The production build writes a version 2 carried
lettering plan, while the page currently draws lettering from each drawing.
An adapter for the page's actual lettering and stroke geometry is still needed
before this check can establish production acceptance. The checker has clean and deliberately
broken geometry controls in `test/zoom-checks.test.mjs`.

## Build input

The adapter is a Node ES module with one default export:

- `commit`, `minZoom`, `maxZoom` and `center` identify the emitted build,
  range and fallback review centre. Coordinates are longitude, latitude.
- `events` records each drawing handover and feature arrival as
  `{ kind: 'handover' | 'arrival', zoom, at? }`. Label stops also supply
  events. Include background and transit changes, even when lettering holds.
- `plan` is the build's v1 lettering plan (#234). Each label has an ID,
  kind and ordered stops with `zoom`, `at` (ink centre), `angle` (degrees
  clockwise), and `room` (width and height in CSS pixels). Each stop lasts
  until the next drawing or an explicit `until`. When the renderer
  interpolates between two stops, set `interpolate` on the earlier stop.
- `frameAt(zoom)` reads the build and returns the visible `strokes` (each
  with `id`, `kind`, `path` and `width`), adjacent shared-rail `packs`
  (each with two `ids`, two `paths`, two `widths` and the build's
  `minimum` visible gap), and `ends` (each with `id`, point `at` and
  intended station `bar` ID). Strokes include bars and rendered bus and
  rail lines, with offsets applied. Paths in a pack cover the same stretch
  and end before unrelated junction geometry. Widths and minimums are CSS
  pixels at the sampled zoom. Use `labelOwns` on a stroke for intentional
  contact, such as a line letter on its own line. Optional `handovers`
  are design-approved successor IDs `{from, to}` effective in that frame.

The check measures ink overlap, a 2 px displacement limit measured at the
closer zoom, label persistence, minimum rail gap, and a 1 px rail-to-bar
join limit. It works in projected CSS pixels, so zooming the camera alone
does not count as a moved label. Stroke paths approximate ink as
round-ended segments. Tile and glyph rendering need browser evidence.

## Trial and review evidence

- `npm run check:recall -- --zoom-only` replays the frozen trial captures,
  style and rail geometry listed in `qa/recall/finds.json`. The original
  Classic recall still runs by default, with the trial pins scored alongside it.
- `npm run check:zoom-spacing -- <built trial checkout>` exercises the
  trial renderer model and checks the measured approach and every rail end.
  Its report is scoped to the trial's range.
- `ZOOM_TRIAL_ROOT=<built trial checkout> npm run check:zoom-lists -- <trial origin>`
  runs the trial's route-list ink and placement check every tenth, including
  shoulders of its range where the build places lists. `--blank` is its
  missing-ink control.
- `node qa/zoom-doubled.mjs [--all] <drawing.geojson> ...` compares doubled
  bus-line length and small loop counts between drawings. The report is a
  diagnostic since those shapes can be intentional.
- `npm run check:zoom-captures -- <report.json> <exact preview page URL>`
  captures the report's cameras in both themes. Use the preview for the same
  build. The production page exposes `window.sheetsMap`; the runner also accepts
  `window.__map` or the trial's `window.zoomMap`. The runner verifies the actual camera, writes a
  review-page manifest, records MapLibre's rendered symbol features and tests
  trial rail layer order. Returned feature geometry is source geometry, not
  exact glyph bounds. The images are for agent inspection and review.

## Performance evidence

Use `node qa/perf/load.mjs <preview page URL> 4 <build commit>` from a cold
Chromium context. Supply `SOFTWARE_GL=1` if needed. Record the build,
renderer, Pixel 7 emulation, 170 ms and 9 Mbps, and the 4x CPU throttle.
Compare the first usable rail view to DESIGN.md's 2 s floor. Report cold
transfer size, opening long tasks and times between animation frames
during the pan and zoom. The DESIGN.md opening transfer is a comparison
point without a separate byte ceiling.

For remaining device evidence, use the same built preview on a mid-range
physical phone over the target connection. Cold-open to the district view
and time the first readable rail view. At the worst handover and arrival
from the report, pinch through both ways, including a fast pinch to 16.
Record the device, OS, browser, connection, zooms, time and any blank,
doubled or flickering frames. A software renderer can measure transfer
and show static captures. Its frame times do not establish phone performance.

## Production diagnostics in progress

`node qa/zoom/production-names.mjs [data-dir] [report.json]` samples the
fixed, unpicked station-name candidates from the production drawings. It
compares geographic anchors at the closer zoom while retaining their offsets
in CSS pixels. Multiple names for one station are reported as ambiguous and
are not paired. These candidates do not establish which tile symbols MapLibre
actually placed; they do not cover line-placed or variable-anchor labels.

`production-rail.mjs` projects the emitted rail pieces and station icons and
can produce candidate adjacent pack paths and rail-end matches. Its pack
matching and junction exclusions are diagnostic until corroborated against
rendered views. Neither diagnostic replaces the complete build adapter or the
full `check:zoom` acceptance run.

`npm run check:zoom -- qa/zoom/production.mjs [report.json]` runs the
production candidate adapter using `public/data` (or `ZOOM_DATA_DIR`). It
reads the emitted drawings, bus and offset rail strokes, icon bars, candidate
packs and route ends. Its output includes the build-data timestamp and an
explicit `candidate` evidence mode. The command deliberately fails even if
there are no findings until symbol placement and pack/junction matching have
been calibrated; a candidate report is not an acceptance pass.

For a viewport-level rendered street comparison, run
`node qa/zoom/rendered-streets.mjs <captures.json> <cases.json> <report.json>`.
The cases file is an array of `{ "name", "before", "after" }` entries whose
capture IDs come from the same capture run. The comparator requires the same
camera and theme, a closer second zoom, and exactly one match in each view to
report visibility in both. A street embedded in a route-list symbol counts as
visible. Missing baselines and multiple instances are inconclusive, and all
non-visible-in-both outcomes make the command fail. Matching text in a viewport
is not proof of the same symbol instance or its glyph bounds. The frozen
rendered controls in `test/fixtures/zoom-rendered-streets.json` cover three
observed disappearances, two retained names (one in a route list), and one
unobserved baseline.

The rail evidence helper classifies a bounded rendered gap as below minimum,
at or above minimum, or indeterminate. A threshold crossed by the interval,
unknown measurement bounds, clipping, or icon occlusion is indeterminate; it
never relaxes the specified minimum. The frozen E/T raster cross-section shows
separation but cannot resolve the 2 px threshold, and the Union Station A/N
junction candidate reaches a run endpoint. The historical tapered-pack pin remains a separate
positive rendered-geometry replay. Production candidate reports label their
uncalibrated spacing flags `rail-spacing-indeterminate`; they cannot pass
acceptance until bounds, clipping and junction matching are established.
