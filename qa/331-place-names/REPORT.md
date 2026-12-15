# #331 place names from one common plan — first slice + staged design

After the hall anchors (#762): place names (city/town/neighbourhood) were the
remaining lettering MapLibre re-decided per drawing/viewport
(`place-<n>` in `public/js/sheets/style.js`: `text-variable-anchor` on the
whole-district and area drawings). The lettering plan
(`scripts/lib/lettering-plan.mjs`) had no place handling at all, and
`scripts/sheets.mjs` emits no place features — places come from the ground
tiles. Neighbourhoods already had a joint plan in `scripts/lib/basenames.mjs`
(#235) that the renderer never consumed, and it did not cover city/town.

## Principles in play (docs/principles.md, quoted)

4. **Every label clearly belongs to one thing.** A label that can't be tied
   to its line or place at a glance is dropped, not nudged ("Name what can be
   read as named", "Where the labeling rules come from").
5. **The map is calm, not crowded.** A mark is there because someone looking
   at that much of the city needs it ("Every mark earns its place",
   "By zoom level").
6. **The map looks designed by a person:** even packs, clean branches, lines
   that end together ("It looks designed", "Shared track").

## This slice (plan records centre/side; renderer consumes with fallback)

- `scripts/lib/basenames.mjs`: `readPlaces` takes a `classes` list;
  `ALL_PLACE_CLASSES` adds city/town. Placement measures a major city
  (rank ≤ `PLACE_MAJOR_RANK`) at its larger styled size. Every placed name
  records one ground centre (`at`) and one `side` (`center` today);
  `planOf` writes `side` and city/town `kind`; `checkPlan` rejects a side
  the page cannot stand.
- `scripts/basenames.mjs`: the build reads all five classes, so cities and
  towns are checked on every drawing from their first zoom inward at one
  centre — the same rule neighbourhoods already had.
- Renderer consumption is **staged, not in this slice**: CI proved reading
  `side` from the ground source breaks `test/basemap-names.test.mjs`
  ("the pack holds place.side") — the committed ground pack carries only
  fields the style reads, and `side` exists nowhere in the planet tiles.
  Consuming the plan therefore needs stage 1 below (bake `side` into the
  pack during the basemap rewrite, joining by name+point), after which
  `place-<n>` splits into a planned layer reading `side` and today's
  variable-anchor fallback — the #762 hall pattern. No style change here.

## Later stages (sized, not in this PR)

1. **Tile bake**: write the plan's `side` (and centre) into the ground
   place features (`scripts/lib/basemap.mjs` kept properties), so
   `place-<n>-planned` starts taking places over. Needs a ground rebuild
   decision and the #235 stage-2 room accounting against the lettering
   plan for city/town at z8.75–z12.
2. **Non-centre sides** — done in this slice: `placeBaseNames` tries sides
   of the point (`SIDE_ORDER`, `sideBox`) only after every centre move fails,
   keeping the place's own point as `at` and recording `side`; bakePlaces
   (stage 1) already writes that side into the ground pack, and the renderer
   keeps today's variable-anchor fallback until a planned layer reads it.
   `checkPlan` audits the side box. Centre placements are unchanged (sides
   tried only after moves), so bake on/off captures are identical wherever
   `side` is `center` — and, the renderer not yet reading `side`, everywhere.
   DENVER/AURORA on the whole-district sheet remain the cases that need it
   read at draw time (principles.md, "A place's name gives way to a line…
   DENVER and AURORA are not drawn in a phone's Whole network view").
3. **Lettering-plan unification**: fold basenames entries into
   `lettering-plan.json` stops so `check:plan` audits places with the
   other kinds, once stage 1 bakes them.

## Evidence

Unit tests in `test/basenames.test.mjs` (city/town read, centre+side
recorded, bad side caught, style split). Captures: z10/z12 at Denver,
Aurora and Boulder, light+dark, 390px, own build via mac-job —
`shots-after/` in this folder, read by the implementer; expected to match
today's placements exactly, since no tile carries `side` yet.

Stage 2 (this slice, PR #772): real plan from `build:basenames` places 687
names — 679 `center`, 8 on a side (EDWARDS/HOLCOMB bottom, NIWOT left,
PARKER bottom-left, SUPERIOR top-right, CLIFTON top-left, MILLS/FORT
THOMPSON top), 20 with no room dropped. `check:plan` passes. Bake-control
(own build, mac-job 1338 and rerun 1344): 11/12 captures byte-identical
bake off vs on in both runs; the one differing capture rotated between
runs (union-z10-light, then union-z12-light; same 10-byte delta, pixel
diff spread over the whole frame) — capture nondeterminism, not the bake:
the renderer does not read baked `side` yet, and none of the 8 side towns
is in the Denver/Aurora/Boulder views. CI test/recall/workers pass.
