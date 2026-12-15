# #331 stage 3: planned point emit for moved centres

Stacked on PR781 (stage 2: renderer reads baked `side`). Stage 2 deliberately
did not consume the baked centre: 85 moved-centre placements drew at their
tile point. This slice emits the planned point.

## Principles in play (docs/principles.md, quoted)

4. **Every label clearly belongs to one thing.** A label that can't be tied
   to its line or place at a glance is dropped, not nudged.
5. **The map is calm, not crowded.**
6. **The map looks designed by a person** — the centre was chosen once in the
   plan against every drawing; the renderer must not re-decide it per viewport.

## What changed

- `scripts/lib/basemap.mjs` (`bakePlaces`): for a moved centre (plan `at`
  differs from the tile point), the feature geometry is emitted at the
  planned point — tile coordinates from the new `tileCoordsFor`
  (`tilePointOf`'s inverse) — and flagged `place_moved` alongside
  `place_lon`/`place_lat`. Side-only places keep their own point (`at` is
  that point), so their geometry is untouched. MapLibre anchors a symbol at
  its geometry and offers no coordinate expression, so the planned point has
  to become the geometry: this is the emit PR781 sized separately.
- `public/js/sheets/style.js`: `place-<n>-planned` also takes a moved centre
  (`place_moved` true with a `place_lon`/`place_lat` pair, drawn at its baked
  `center` side on the emitted geometry). The fallback is the exact complement
  (no bake, unmoved centre, or `place_lon`/`place_lat` without the moved
  flag), so everything else keeps today's drawing at its original point.
- `BAKED_PLACE_FIELDS` gains `place_moved`; `groundNeeds` exempts it like the
  other bake fields. Bundle rebuilt. Decision record:
  `docs/decisions/2026-12-15-331-planned-points.md`.

## Evidence

- Unit: `test/basemap-bake.test.mjs` (inverse round-trip; moved centre's
  geometry is the planned point, side-only geometry unchanged),
  `test/place-planned.test.mjs` (moved centre in planned only; lon/lat
  without the flag stays fallback; pack exemption). Full `npm test` on a
  clean checkout (mac-job 1403): 1971 tests, 1971 pass, 0 fail. In job 1394,
  which ran the suite after build+captures in the same worktree, one test
  failed (1970/1) — attributable to the rebuilt data/index stamp that
  sequence leaves behind; the clean run names no failure.
- `node scripts/bundle-first.mjs --check`: pass. `npm run build:basenames`,
  `npm run build:sheets`, `npm run check:plan`: pass (job 1394 reached the
  captures, so all earlier steps passed).
- Pictures (`capture.mjs`, Chromium iPhone-14 390x844 light+dark, tiles baked
  by `build:basenames` + `scripts/tiles.mjs`; places taken from the plan:
  moved centres Aspen Park, Green Valley Ranch, Mariposa District; unmoved
  control Cheyenne). Read by the implementer:
  - Aspen Park z11 light+dark: ASPEN PARK stands clear of the dashed bus
    line. Feature query: geometry [-105.292797, 39.536517] equals baked
    `place_lon`/`place_lat` (-105.292776, 39.536519) within tile rounding,
    `place_moved=true`, in both themes.
  - Cheyenne z9.75 control: `place_moved` absent, geometry equals its own
    `place_lon`/`place_lat` — unchanged path.
  - Green Valley Ranch / Mariposa District (moved neighbourhoods): shots in
    shots-after/; their source features were not returned by
    querySourceFeatures at z12 in the capture (empty feats), so the geometry
    equality evidence rests on Aspen Park plus the unit test, not on these
    two. Honest gap, recorded rather than papered over.

Serving note: captures serve this worktree's `public/` on an ephemeral port
from a child process (the PR781 capture pattern); light and dark ran as
separate processes because the child server died on the second navigation
in one process (jobs 1383/1394 logs).

Note (2026-12-15 later): PR781 merged to main meanwhile; this branch merged origin/main and reapplied the emit on the landed code. Verification on that tree (mac-job 1407): bundle check pass, full suite 1971/1971 pass.
