# #1122 ground place copies past MapLibre's allowed extent

**Problem:** the nightly health check failed on phone-light and phone-dark with
console warnings, `Geometry exceeds allowed extent, reduce your vector tile
buffer size`. Priority: map stability / clean console (principle 5); no rider
information changed.

**Cause:** `bakePlaces` moves a planned place centre by rewriting a place
feature's point in every ground tile that carries it. OpenFreeMap places a
place in the 3×3 tiles around it, with coordinates up to ±2×extent; a moved
point can pass that range in an outer tile. MapLibre clamps it and logs the
warning. The ground tile containing the planned centre still carries the point
within range, so the out-of-range copy can be omitted.

**Before:** checkout `3d8ad137303b93eb400f325549489073a38f15c9` (the bake
without the omission), tiles rebuilt from the live build's data and basenames
plan. The health check failed both themes; `node qa/1122-tile-extent/capture.mjs
before` counted 1 extent warning per theme on the health check's own zoom
sequence.

**After:** this branch's bake, rebuilt from the same data. `capture.mjs after`
counts 0 extent warnings in both themes. It also asserts, at every affected
name it photographs, that transit drew and that the planned name is rendered:
AURORA (z12), CENTENNIAL (z12), CIVIC CENTER (z13) and KEEWAYDIN (z14) render in
both themes, with the same transit feature counts before and after. The PNGs
(390×844 at dpr 2, light and dark) are `before-*`/`after-*` beside this file.
Unrelated labels can shift between a pair because MapLibre places symbols in
load order; the named target is present in both.

SHERIDAN is not photographed: it shares a station's name and is removed from
the place layers by that station-name filter (`public/js/sheets/style.js`).
That is separate from this fix; it is filed on its own.

**Detector evidence:** `test/basemap-bake.test.mjs` has a new regression test
built from a tile place copy at y=8080 whose planned centre moves to y=8210;
before the fix `node --test test/basemap-bake.test.mjs` failed (4 tests, 1
fail), after the fix it passes 4/4. `scripts/lib/basemap.mjs` drops only a
moved copy whose planned point exceeds `±2 × extent`; unmatched features,
in-range moves and other layers are untouched. Full `npm test` on the PR:
2293 tests, 2292 passed, 0 failed, 1 skipped.

**Limits:** checked with the live build's data; no deployment or live refresh
was performed by the capture job. Visual inspection covered the four captured
views in both themes, not the whole map. The live health check is run after
deploy.
