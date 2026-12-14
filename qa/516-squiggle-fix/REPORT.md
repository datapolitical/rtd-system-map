# #516 downtown knot — fix and verification

Branch `mac/516-knot-fix`, base `e227998e`. Code commits `4495f328`
(bounds) and `c7a7915c` (bay-turn corrections). Nothing pushed.

## What was wrong (verified, job 1012 diagnosis confirmed)

At Chris's zoom band (z≈11.7–11.9, sheet 1.5–2) the Market St diagonal
was drawn as a bent staircase across the blocks, with a light-blue
pretzel west/below the Union Station chips and a pink Z-stub east of
them (`before-chris-band-1317.jpg`, Chris's own 13:17 screenshot).
Two pixel-sized drawing moves were most of a downtown block there:

- the merge-distance rounding (`rounded` at the cell distance)
  averaged across the 6 px merge window over every turn — bounded
  before only at zoom 14–15;
- the pull toward a folded-in parallel street (drawn midway) moved a
  kept street up to half the merge distance off its own line, block
  by block, stair-stepping straight streets.

## The fix (`scripts/lib/sheets.mjs`)

- **(a) Pull bound** — the halfway pull toward a folded neighbour is
  capped at `busPullMetres` (20 m) on the ground, pulled back toward
  the kept street's own line. Never below 1 px (see below).
- **(b) Rounding bound** — merge rounding moves a point at most
  `busRoundMetres` (6 m), never below 1 px, at all zooms except
  12–13 (see "scope" below) and exactly as before at 14–15.
- **(c) Bend bound** — `filleted()` takes a bend cap
  (`busBendMetres`, 12 m): corner bézier points are clamped to the
  corner and the own-bend smoothing (`rounded` at `busTurn`/2) moves
  no point farther than the cap. This is the z13/z14 ramp-hairpin
  smoothing.
- **Spike guard** (found while verifying): bridging a loose end to a
  point its own street already passes drew the street out and back
  along itself — a spike the old unbounded rounding collapsed and
  the bound now preserves. Both bridges (end-to-end pairs and the
  walk-to) now skip a join the street is already at (within 0.5 px).
  `stationWays` likewise only counts a route as already at its bays
  if the drawn street actually passes the bay node.

Ring-gathering kept (off was worse, per diagnosis).

## Scope decisions (measured, not assumed)

The first cut applied the bounds at every zoom and broke nine
existing geometry tests, all truth pins: at zoom 8.75–13 the metre
caps go sub-pixel, route 11 lost its Mississippi branch at
Monaco/Leetsdale (drawn onto the chord), route 483 its branch at
Chambers/Pheasant Run, and a turn into station bays folded short.
Bisecting the caps showed the bend bound innocent and the other two
at fault in different zooms, hence:

- bounds never below 1 px (below that they switch the move off
  where the tidies downstream are tuned with it on);
- rounding bound not applied from zoom 12 to 13, where a bay turn is
  shorter than the merge distance and the #308 tidies fold it unless
  the corner is smoothed over the full window. The zoom 12 drawing
  was verified clean at Union Station as it stands
  (`qa/516-chris-view/`), and its downtown displacement is unchanged.

Full suite after corrections: **1844 pass, 0 fail** (`npm test`).

## Displacement, before/after (drawn vertices vs `streets.geojson`)

±2 km box around 39.7528/−105.0003, same measurement both sides
(`busStreets` at each zoom; script kept in `qa/.scratch/516/`):

| zoom | max before | max after | p95 before | p95 after | >40 m before | >40 m after |
|---|---|---|---|---|---|---|
| 11.7 | — | 43.8 m | — | 30.5 m | — | 4 |
| 11.75 | 58.9 m | **38.3 m** | 44.2 m | 32.8 m | 28 | **0** |
| 11.9 | — | 37.3 m | — | 27.0 m | — | 0 |
| 12 | 49.8 m | 49.8 m (exempt) | 33.6 m | 32.1 m | 10 | 10 |
| 13 | 41.8 m | **23.3 m** | 20.3 m | 13.0 m | 1 | **0** |
| 14 | 51.6 m | 51.6 m (unchanged) | 8.2 m | 8.2 m | 1 | 1 |

(z14's single >40 m vertex sits 2.7 km out, routes 10/16/20 SW
Denver, pre-existing and untouched. A wider first probe found
124.5 m vertices pre-fix well outside this box — routes 37/72
regional draws, not the downtown knot.)

Residual downtown vertices over 20 m at z11.75 (71 of 447, p95
32.8 m ≈ 1.9 px) are the wide sheet's schematic offsets (divided
roads middled, hall streets drawn to walls); the systematic
staircase/pretzel geometry is gone (below).

## Captures (390×844, Network, centre 39.7528/−105.0003)

All read by eye; 0 page errors, actual zooms in `manifest.json`:

- `after-z11.7/11.75/11.9-{dark,light}.png` — **Chris band: pretzel
  and pink Z-stub gone**, Market St diagonal straight, downtown grid
  even in both themes.
- `after-z12-*.png` — unchanged geometry (exempt band), clean at
  Union as before.
- `after-z13-dark.png` + `after13-union.png` — the pink ramp nub
  west of the hall (`before-z13-union.png`, base code) is **gone**;
  FF-family vertices near the ramp are within 9–23 m of their raw
  street (23.3 m is the FreeRide/hall-wall offset).
- `after-z14-dark.png` + `after14-union.png` — hook wart at the ramp
  bend gone (`before-z14-union.png`); the smooth ∩ ramp curve that
  remains ends flush at the hall's NW corner and follows the raw
  street's own bend (FF routes ≤9.4 m off raw at z14).

Rebuild note: captures are from the final code (`npm run build:sheets`
×2, tiles recut by the dev server). The dev server here could not
serve PMTiles ranges (200 full-body instead of 206) and the page's
stamped archive list must match the rebuilt archives, so captures
were served by a small Range-capable node static server on the
assigned port 8788 (stopped after capture; poster stamps reverted).

## Principles 1 vs 6 judgement

Principle 1 (nothing a rider acts on is wrong) beat tidiness twice,
deliberately:

1. **The ∩ ramp at Union stays.** It is the concourse ramp's real
   bend (raw waypoints trace it; drawn within 9–23 m). Straightening
   it would draw routes 15/19/FF off their street. What the fix
   removes is the drawing's own overshoot nub on that bend.
2. **Zoom 12 keeps the old rounding.** Bounding it folded real bay
   turns short of their stations (a rider-facing truth failure,
   pinned by `station-ways.test.mjs`) for a displacement gain the
   zoom-12 drawing does not need at Union (verified clean in
   `qa/516-chris-view/`).

Elsewhere the bounds only pull drawing back onto streets — lines
read straighter *because* they are truer (Principles 1, 2, 6 aligned).

## Tests added

`test/knot-bounds.test.mjs`: pins the `rounded` move cap, the
`filleted` bend cap, and downtown on-street bounds at z11.75
(max < 100 m, ≤40 vertices over 40 m; measured 38.3 m / 0).
