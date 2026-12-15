# #237 scoping: tile and serve the build's ground GeoJSON

Status: design/scoping only, for Chris's scheduling decision. No serving
implementation here. Base engine: `mini/268-ground-rebase` at `956e0a9de`
("Ground: draw each drawing's streets, water and parks from OpenStreetMap",
part of #241). That branch writes one GeoJSON per sheet drawing to
`build/ground/ground-<id>.geojson` via `scripts/lib/ground.mjs` +
`scripts/ground.mjs`, and says in its own header: *"It is not served yet: a
drawing at 16 is tens of megabytes, over Cloudflare Pages' 25 MiB file limit,
so the drawings are the input of the tiling step the zoomable map will get
(#237), not site files."*

## Why this exists (DESIGN.md ground rules)

Quoted from DESIGN.md, "Zero maintenance" / Rule 2, and "Ground (our build,
#241)" on the rebased branch:

> **In short:** derive the network from RTD's data, rebuild and look before
> publishing, and never let a bad update break the site.

> The streets, water, parks and rivers on the ground are drawn by the build
> (`scripts/lib/ground.mjs`, `scripts/ground.mjs`), one drawing per sheet's
> zoom, from the committed OpenStreetMap tiles at their deepest zoom (14).
> No other tile generator decides what is on a drawing:

> - **Streets only add as you zoom in.** … motorways on every drawing; trunk
>   and primary from 11.5; secondary, tertiary, minor and service roads
>   from 13.5.
> - **Each drawing is smoothed at its own scale.** Lines and rings are
>   simplified to 0.35 px of that drawing's pixels, and a line under 0.75 px
>   or a polygon under 1 px² is not drawn.
> - **Water, parks and rivers** are drawn on every drawing from the same
>   deepest tiles, at the same scale.

> The output is `build/ground/ground-<sheet id>.geojson` … It is not served
> yet: #237 tiles the drawings, and a drawing at 16 is over Cloudflare
> Pages' 25 MiB file limit as one file. Place names and buildings still come
> from OpenFreeMap's own tiles until #235 and #243.

Rule 2 (paraphrase of the diagram): *we rebuild; Cloudflare only publishes* —
the build on our machine produces `public/`; `npm run deploy` runs the
publish check and uploads. So tiling belongs in the build (`scripts/tiles.mjs`
pipeline), not in any runtime fetch of the GeoJSON.

## Principles that govern this change (docs/principles.md)

> 1. **Nothing a rider acts on is wrong:** which line, which station, how
>    often, where it goes. A drawing may be tidied; a fact may not.
> 2. **It is a pleasure to use, and everything can be read.** … Every pan,
>    zoom and tap answers at once and stays smooth on a mid-range phone;
>    whatever a rider pans or zooms to is already drawn; nothing makes them
>    wait, hunt or tap twice.
> 6. **The map looks designed by a person:** even packs, clean branches,
>    lines that end together.

Priority order matters here: seams/doubled streets at tile edges are a
Principle 1 + 6 fault (wrong-looking ground must not read as a real street
change); slow first load or blank-across-a-pan is a Principle 2 fault. A
tiling that ships smaller files but pops or double-draws fails, however good
the byte count.

## Output sizes per drawing (the blocking fact)

Given for this scoping (956e0a9de engine output, JSON GeoJSON, uncompressed):

| Drawing (sheet id) | Zoom | GeoJSON size | vs CF Pages 25 MiB/file |
|---|---|---|---|
| 0 | 8.75 | ~2.6 MB (smallest) | fits alone, but still one fetch for whole district |
| 1 | 10 | between endpoints — remeasure at impl kickoff | — |
| 2 | 12 | between endpoints — remeasure at impl kickoff | — |
| 3 | 14 | between endpoints — remeasure at impl kickoff | — |
| 4 | 16 | ~86.4 MB (largest) | **3.5× over the 25 MiB limit** |

Notes: sizes grow monotonically with zoom (more street classes from 11.5/13.5,
less simplification loss). Do not hardcode the 2.6/86.4 figures in code —
they are one build's measurement; the implementation step must re-run
`node scripts/ground.mjs` on the rebased engine and record the manifest
(`ground.json` already carries per-drawing `bytes`, counts, classes) as the
before/after baseline. Even the smallest drawing is wrong to serve whole:
Principle 2 ("whatever a rider pans or zooms to is already drawn" — and
nothing else is paid for).

Cloudflare Pages constraints to design against (verify at impl; these are
the ones the repo already encodes): 25 MiB max per file (`MAX_ARCHIVE_BYTES`
in `scripts/lib/tile-zooms.mjs`, `SPLIT_BYTES`/`MAX_ARCHIVE_BYTES` in
`scripts/pack-tiles.mjs`), and a site file-count budget that loose-PBF
publishing already blew — #297 comment in `scripts/pack-tiles.mjs`: *"the v2
build publishes ~15,500 files; packing them into a few PMTiles archives drops
the tile files from ~15,152 to ~12 archives"*.

## Tiling options

### A. Reuse the sheet tile cutter + existing PMTiles packer (recommended)

Cut each ground drawing with the same cutter `scripts/tiles.mjs` uses for
sheets/routes (512px-tile convention via `drawingTileZooms()` in
`public/js/sheets/style.js`: a drawing's source maxzoom is under its own zoom,
e.g. floor(zoom)−1, finer at wide drawings ≤12), producing per-family
loose `.pbf` tiles under `public/tiles/ground-<id>/`, then let
`scripts/pack-tiles.mjs` pack them as their own PMTiles family
(`familyOf` = directory name; families must stay separate because overlapping
families carry different bytes for the same coordinate — the packer already
documents the duplicate-coordinate failure).

- Pros: one cutter, one packer, one loader (`public/js/sheets/pmtiles.js`,
  behind `?tiles=pmtiles`), one publish check (`tile-zooms.mjs` can extend
  its ground check from "non-empty" to per-drawing zoom folders). Seam
  behaviour (buffer/clip at tile edges, label rule "a name across a tile's
  edge is not set" — ground has no labels, but street *lines* crossing edges
  need the same clip+buffer discipline) is already exercised by sheets.
- Cons: five ground families × zoom bands = more archives; packer SPLIT_BYTES
  (6 MiB) will split the z16-band family by area — fine, that's its job, but
  archive count must be reported against the Pages file budget.
- Per-drawing zoom range: each drawing serves its own band (as sheets do:
  id 0 whole-network from minzoom 0; others floor(zoom)−1 … next−1). Ground
  at 8.75 needs only motorways, so its tiles are tiny; ground at 16 is the
  big one and only its band's tiles are fetched at that zoom.

### B. One PMTiles archive per drawing, cut directly

Skip loose PBFs; write MVT tiles straight into `buildPMTiles()`
(`scripts/lib/pmtiles-writer.mjs`) per drawing, band-split by the packer's
rules.

- Pros: fewer intermediate files in `public/tiles/`; no loose-tile cleanup.
- Cons: duplicates pack-tiles.mjs banding/splitting/manifest logic (risk of
  two packers drifting); bypasses the publish check's on-disk tile-zoom
  verification, which #237's "Done when" leans on (planted-seam check needs
  to inspect cut tiles). Only worth it if A proves too slow at z16 build time.

### C. Keep one archive for all ground drawings, zoom-keyed

- Rejected on the packer's own evidence: overlapping families with different
  bytes per coordinate cannot share an archive (352 duplicate coordinates,
  job 583). Ground drawings differ per zoom by construction (street classes,
  simplification), so C fails the same way.

### D. Serve GeoJSON as-is, split by Pages limit only

- Rejected: 86.4 MB drawing still needs splitting into ≥4 files with no
  spatial locality; every pan pays whole-drawing parse cost somewhere.
  Violates Principle 2. Also every drawing would be fetched whole at its band.

**Recommendation: A**, with B held as build-time fallback only if cutting
z16 through the sheet cutter is measurably too slow (measure, don't guess).

## Load-path impact

Today (main): `scripts/tiles.mjs` unpacks the committed OpenFreeMap pack
(`basemap/`, ~34 MB) verbatim into `public/tiles/ground/`, then
`pack-tiles.mjs` packs it. The page loads ground tiles for the viewport via
the PMTiles loader (or loose PBFs offline).

After #237: ground comes from our own drawings instead of the pack's tiles.
What changes at runtime:

1. **Source URL/family per drawing band** — the style's ground source must
   point at the active drawing's family (same pattern sheets already use),
   swapping at band edges (halfway zooms, `edge(i)` in style.js). Risk:
   a visible street-set pop at a band edge if the two families disagree at
   the boundary zoom — STREET_RULE thresholds (11.5, 13.5) sit inside bands
   by design, so neighbours should nest (only-add rule); verify visually.
2. **Bytes per viewport** should drop at low zoom (8.75 drawing carries only
   motorways + simplified water/parks, vs the pack's per-zoom set) and stay
   similar at 16. First-visit cost is the #589-style range-request pattern
   (header + root directory, then tiles) — unchanged loader.
3. **Offline**: keep "tiles of places looked at" (issue text) — PMTiles
   range caching already gives this; no GeoJSON whole-file cache to unwind.
4. **Build time**: cutting five ground drawings (z16 = 86 MB GeoJSON input)
   plus packing is the new cost, on our machine, at build:basemap/sheets
   cadence — not per-hour (Rule 2: hourly timer only alerts). Must be timed
   in the impl and reported; if z16 cutting dominates, option B's direct
   path is the lever.

Main risk to Principle 2: tile-edge seams for lines/polygons crossing tiles
(clipped water/park polygons, street lines ending at a tile edge and
restarting). Mitigation is the cutter's buffer, verified by the planted-seam
check #237 requires: cut a build with a deliberate seam fault (e.g. zero
buffer) and confirm the check catches it, then confirm none on the real cut.

## Visual check plan

Reservoirs named in the brief: **Union, Confluence, I-25/I-70, and the
8.75 reservoirs** — i.e. places where ground detail (interchanges, water,
park polygons) is dense enough to expose seam/simplification faults, in
both themes (light/dark — contrast of street casing and water against land
differs per theme; DESIGN "Dark mode" / Quality floor).

For each place × theme × drawing band edge (just below / at / just above
the halfway zoom between drawings): capture before (OpenFreeMap pack ground,
current main) and after (tiled build ground) at matched zoom/viewport.
Pass criteria:

- No street, watercourse or park polygon clipped, doubled, or offset at a
  tile edge (planted-seam control run first, per evaluation rules: a
  detector that misses a known fault is broken, not proof).
- Street classes appear only by the STREET_RULE thresholds; zooming in only
  adds streets (no street vanishes across a band edge).
- Water/park shapes simplified at the drawing's own scale (0.35px) — no
  reservoir shoreline steps at tile boundaries; Union/Confluence water and
  I-25/I-70 interchange ramps continuous across tiles.
- Light and dark both: ground quiet under the network (Principle 5/6),
  no casing halo or seam line visible against land.
- Pan/zoom in motion (not just stills): no blank tiles, no pop-in lag on a
  mid-range phone profile; measured load (rtd:load-style timing) reported
  before/after. A capture can't show motion — DESIGN is explicit on this.

Evidence bar per docs/evaluation.md: name version/commit, rider consequence
(seam = wrong-looking street/water), priority order (P1 correctness of
ground under lines, P2 smoothness), preserve before/after captures.

## Migration and rollback from the OpenFreeMap ground pack

Current state: committed `basemap/` pack (OpenFreeMap planet extract) is
source of truth; `unpackGround()` writes it to `public/tiles/ground/` at
build; place names/buildings still from the same tiles until #235/#243
(the ground engine on 956e0a9de does **not** replace names/buildings).

Migration sequence (implementation issue, not this note):

1. Land tiling behind the existing `?tiles=pmtiles` switch first — ground
   family swap is a style-source change, reversible by URL.
2. Cut our ground as a *new* family (`ground-<id>`) alongside the pack's
   `ground/`; do not overwrite the pack unpack in the same change.
3. Flip the style's ground source per drawing band; keep pack unpack in the
   build (names/buildings still need it) — #235/#243 own removing those.
4. Publish check extended (`tileZoomProblems` ground branch) before flip.

Rollback: because the pack stays committed and unpacked, rollback is
"point the ground source back at the pack family and redeploy" — one build,
no data recovery. The `basemap/` pack must not be deleted until #235/#243
land and a full release has shipped on our ground. Keep the two ground
sources' manifests (`archives.json`) so a bad deploy can be bisected by
family. If a seam fault ships, rollback beats patching forward: riders see
wrong ground immediately (Principle 1).

## Estimate (for scheduling)

Agent time, implementation + checks, one issue-sized engagement:

- Remeasure per-drawing sizes + build-time the z16 cut: ~0.5 h
- Wire cutter → `ground-<id>` families → packer/manifest/publish-check: 2–4 h
- Style source swap per band + loader/offline path: 1–2 h
- Planted-seam detector control + fix loop: 2–3 h
- Visual captures (4 named places × 2 themes × band edges) + load measure
  on phone profile, before/after: 2–3 h
- buffer/clip fixes if seams appear: contingency 2–6 h (dominant uncertainty)

**Total: ~8–14 h agent time (range rests on the seam contingency; no
measured history for this exact step yet — first sub-step is the remeasure,
which will firm this up).** Build-machine time excluded (cut+pack minutes).

## Recommendation

Schedule it, on option A, as one implementation branch off the rebased #268
engine once that lands. Gate order: (1) remeasured sizes/build-time reported,
(2) planted-seam control proven, (3) visual set passes both themes, (4) flip
behind the PMTiles switch with pack rollback intact. Do not delete the
OpenFreeMap pack in this work; #235/#243 finish that migration.

Refs #237. Design only — no serving code in this change.
