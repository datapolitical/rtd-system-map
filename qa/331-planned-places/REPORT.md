# #331 stage 2: renderer consumes the baked place side

After the hall anchors (#762) and the basenames bake (#770, #772): the last
side-bearing lettering MapLibre still re-decided per viewport was place names
(`place-<n>` in `public/js/sheets/style.js`: variable anchors on the
whole-district and area drawings). The basenames plan already records one
centre and one side per place (687 names placed by `build:basenames` on this
data: 679 `center`, 8 on a side, 85 centre-moved, 20 dropped), and
`bakePlaces` already writes `side`/`place_lon`/`place_lat` into the ground
tiles at unpack. This slice makes the renderer read the side.

## Principles in play (docs/principles.md, quoted)

4. **Every label clearly belongs to one thing.** A label that can't be tied
   to its line or place at a glance is dropped, not nudged.
5. **The map is calm, not crowded.**
6. **The map looks designed by a person** — sides chosen once in the plan,
   not re-decided per tile/viewport.

## What changed

- `public/js/sheets/style.js`: each drawing now pushes `place-<n>-planned`
  immediately before the fallback `place-<n>` (same position in every
  drawing, so `smoothLayer`'s by-index match to the next drawing holds).
  The planned layer takes places whose tile carries a baked side other than
  `center` and stands at that one side (`text-anchor: ['get','side']`, the
  hall-anchor pattern of #762, radial gap 0.9em for point places / 0.4em for
  area drawings, matching the variable-anchor gaps they replace). The
  fallback keeps today's filters plus "no baked side, or baked `center`",
  and its layout is unchanged (variable anchors on whole/area drawings,
  centred closer in), so nothing moves until the plan records a side. The
  baked centre (`place_lon`/`place_lat`) is deliberately not read: a side is
  planned from the tile's own point, and 85 centre placements are moved
  centres the tile geometry does not carry — consuming those needs a
  point-feature emit, sized separately (see qa/331-place-names/REPORT.md).
- `scripts/lib/basemap.mjs`: `BAKED_PLACE_FIELDS` (`side`, `place_lon`,
  `place_lat`) declares the bake-supplied fields; `groundNeeds` exempts them,
  since no planet tile holds them and the committed pack can never owe them.
  A tile unpacked without `basenames.json` simply never matches the planned
  layer and the fallback draws the place.
- `public/js/live-alerts.js`: `belowLabels`' metadata-free fallback now
  anchors one alert-mark copy per drawing band, before the planned layer,
  instead of stacking a copy in the same band above the planned name.
- `public/js/sheets/first.js`: rebuilt bundle (`node scripts/bundle-first.mjs`);
  the page executes the bundle, and publish-check fails a stale one.
- Comments in `scripts/tiles.mjs`, `scripts/lib/basenames.mjs`,
  `test/basemap-bake.test.mjs` updated to the consumed state.

## Evidence

Unit: `test/place-planned.test.mjs` (planned layer present before the
fallback in every drawing, both themes; filters disjoint and jointly covering
today's places, checked through MapLibre's own `featureFilter`; alert-anchor
dedupe; pack exemption). It fails on HEAD (no planned layers, no
`BAKED_PLACE_FIELDS`). `test/basemap-names`, `basemap-bake`, `basenames`,
`live-map-alerts`, `area-names`, `sheets`, `key-slot`: pass.

Pictures (this folder, `capture.mjs`): Chromium, iPhone-14 profile at
390×844, light and dark, Live off. Before = HEAD style+bundle on the same
baked tiles; after = this branch. Tiles baked with `npm run build:basenames`
(687 placed) + `node scripts/tiles.mjs`. Read by the implementer:

- Parker (city, planned `bottom-left`, from z8.75) z10 light+dark: before,
  PARKER is centred on its point and struck by the dashed bus line; after, it
  stands clear to the right of that line at the planned side.
- Superior (town, planned `top-right`, from z10) z10.5 light: before, no
  SUPERIOR is visible at its point at all; after, SUPERIOR stands clear of
  the FF line beside its point.
- Niwot (town, planned `left`, from z10) z10.5 dark: before, NIWOT is centred
  on the diagonal road and struck through by it; after, it stands clear to
  the right of its point.
- Union z12 light (control, centre places): station names, chips and lists
  unchanged to the eye; no overlaps introduced.

Serving note: the assigned port 8788 was held by a concurrent job's server
for this whole run, and the rules forbid killing it, so `capture.mjs` serves
this worktree's `public/` on an ephemeral localhost port from a child
process it kills by exact PID. The opening-archive stamp in `index.html`
was restamped locally to the recut archives for these captures (the
recut's new PMTiles hashes otherwise 404 the overview archive that carries
place features) and restored afterwards; `index.html` is unchanged in git.

## Still open under #331

- Baked centres (`place_lon`/`place_lat`) are not consumed: 85 moved-centre
  places still draw at their tile point. Consuming them means emitting
  planned place points (a tile-format change), and folding basenames into
  `lettering-plan.json` stops so `check:plan` audits places with the other
  kinds (qa/331-place-names/REPORT.md stages 1–3).
- Line lettering places at fractional zooms (`bus-label`/`bus-street` still
  spaced by MapLibre), route-end labels, and the Auraria West cluster
  question (issue comment 2026-12-15, needs Chris) remain open, as does
  physical-device evidence for the whole issue.
