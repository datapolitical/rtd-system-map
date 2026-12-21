# #1122 ground place copies past MapLibre's allowed extent

**Problem:** the nightly health check failed on phone-light and phone-dark with
two console warnings, `Geometry exceeds allowed extent, reduce your vector tile
buffer size`. Priority: map stability / clean console (principle 5); no rider
information changed.

**Cause:** `bakePlaces` moves a planned place centre by rewriting a place
feature's point in every ground tile that carries it. OpenFreeMap places a
place in the 3×3 tiles around it, with coordinates up to ±2×extent; a moved
point can pass that range in an outer tile. MapLibre clamps it and logs the
warning. The ground tile containing the planned centre still carries the point
within range, so the out-of-range copy can be omitted.

**Before:** checkout `3d8ad137303b93eb400f325549489073a38f15c9`, ground archive
`ground-overview-1fe7fad79b18.pmtiles` (rebuilt from the Dec 17 data). The
health check failed both themes with two extent warnings each; the local
capture warning count was 1 at Sheridan, zoom 11, after the health check's zoom
sequence. Reproducible with `qa/checks/health.spec.mjs` and
`node qa/1122-tile-extent/capture.mjs before`.

**After:** ground archive `ground-overview-334e61565c18.pmtiles`. The same
health check passes 2/2 with no console warnings, and `capture.mjs after`
reports 0 extent warnings in both themes. The before/after PNGs (390×844,
light and dark, z11 hub and Sheridan) show unchanged map rendering.

**Detector evidence:** `test/basemap-bake.test.mjs` has a new regression test
built from a tile place copy at y=8080 whose planned centre moves to y=8210;
before the fix `node --test test/basemap-bake.test.mjs` failed (4 tests, 1
fail), after the fix it passes 4/4. `scripts/lib/basemap.mjs` now drops only
a moved copy whose planned point exceeds `±2 × extent`; unmatched features,
in-range moves and other layers are untouched. Full `npm test`: 2293 tests,
2292 passed, 0 failed, 1 skipped.

**Limits:** checked with the local Dec 17 data build (the live Dec 21 ground
archive differs); no deployment or live refresh was performed. Visual
inspection covered the two captured views in both themes, not the whole map.
