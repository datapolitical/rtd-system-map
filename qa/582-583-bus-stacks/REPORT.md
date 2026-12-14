# #582/#583 — sheet-4 bus lists silently dropped by placement

Base `6278b13` (job 697 evidence in `qa/160-z16plus/`), fix commit `191f4c3`,
check commit `37bca85` on this branch. Servers: `npm run dev` on PORT=8788.
390×844 @2x Chromium, Live off, real RTD data (`public/data/`).

## Mechanism (measured, not assumed)

- Aurora Metro z16/z16.6: source stack `3, 3L, 6, 11,\n15L, 21, 130` and all
  `bus-label`s present (`querySourceFeatures`), rendered count 0, pixels show
  stop rings only. Same at Civic Center and Union Station.
- Experiments (probe.mjs, EXP): `text-allow-overlap` on `bus-stack-4`/
  `bus-number-4` restores every list; hiding all keep-off layers also
  restores them. The keep-off marks (rail, stops, halls, places) placed
  before the numbers win collision and the lists vanish. Depth is the
  amplifier: sheet-4 tiles are cut at z15 (`drawingTileZooms`), one zoom
  under the z16 drawing, so layout spacing/collision boxes baked at the
  tile zoom scale ×2 at z16 and ×3 at 16.6 on screen.
- Boulder (#583): at z16.0 three of five in-frame lists rendered (two lost
  to collision at both zooms); at z16.6 the west lists' instances sit at
  the frame edge (their stretches' centres project off-frame — the frame
  is 1.52× narrower at 16.6). Spacing changes (320/160/130, line-center)
  do not move them: MapLibre anchors short stretches at the tile-segment
  centre (`getAnchors`/`resample` in the worker), geo-fixed. Frame exit
  is the stated rule below, not collision loss.

## Fix (`public/js/sheets/style.js`, drawing 4 only)

- `bus-number-4`, `bus-stack-4`, `picked-number-4`, `picked-stack-4`:
  `text-allow-overlap: true` — the build placed every list clear, so a
  collision with an unseen mark can never silently drop it (same rule as
  the homeless lists, #321). Station names paint above these layers, so
  no name is covered (verified in pixels, both themes).
- `bus-number-4` spacing 320 → 160 tile px: lands the design 320 screen
  px at z16 given the one-under tile cut (was 640 at z16, 970 at 16.6).
- Stated rule: a list steps aside only when its place (stack point,
  stretch centre) falls outside the frame. Pan/zoom returns it.
- No tile recut: sheet-4 at z16 would be 6,496 tiles (vs 2,395 at z15),
  taking `public/` past the 20,000-file publish limit
  (`scripts/publish-check.mjs`). Vehicles/stops untouched.

## Check (`qa/checks/bus-lists.spec.mjs`, 14 tests, light+dark)

- Per hub (Aurora Metro, Civic Center, Union Station, Downtown Boulder,
  centres derived from built data by name): every stack whose point is
  in frame renders at z16.0 and z16.6; every line list rendered at 16.0
  whose stretch centre is in frame at 16.6 still renders.
- Planted control: hiding `bus-stack-4` must report the dropped Aurora
  stack. Passes (caught).
- z14 controls: sheet-3 lists still render at Civic/Union z14.
- Fails without the fix: pre-fix style drops Aurora + Civic stacks
  (shown by rerun); unit test `test/sheets.test.mjs` "sheet-4 lists
  always draw" fails 1/1 pre-fix, passes post-fix.
- Full spec: 14 passed. (A jumpTo pinch variant was dropped from the
  spec: headless paint-fade state makes it flaky; fresh resting loads
  build the same overscaled-z16 buckets.)

## Pictures (`png/`, before = pre-fix style, after = fixed)

32 shots: `{before,after}-{aurora,civic,union,boulder}-{light,dark}-z{16,16.6}.png`,
0 page errors. Read by me (pixels): Aurora stack + both Sable lists render
in both themes at both zooms, station name clear; Civic stack renders
(rotated along Broadway, top under the search pill at this centre —
frame geography); Union lists render around the concourse, name/chips
clear; Boulder south-street `208, 225, JUMP` now renders at both zooms,
west lists remain frame-edge tails at 16.6 by the stated frame rule.

## Limits

- Stills only; pinch-in-motion fade not measured (headless harness
  artifact, see spec note). Live/Go picks use the same layers
  (picked-* covered by the same rule + unit test; not captured).
- Frame-rule tails: at 16.6 from the hub centre, Boulder's west lists
  show their tails at the edge — instance centres off-frame. Stated,
  not silent: the spec's centre rule encodes it.
