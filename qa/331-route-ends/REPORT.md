# #331 route-end labels: a station's own name carries its end

## The change

A picked route's end label steps aside when the current drawing already shows a
station name for that end. Two rules must both hold before it does (#331):

- **on the ground:** the station name is within 150 m of the end point, so the
  same station pair matches at every zoom;
- **on screen:** it is within 60 px. At z16 Union's station name sits 44 px from
  its end, so the earlier 40 px suggestion would have kept the duplicate; at z12
  150 m is only ~5 px, so the metre rule alone would call a 10 px gap 294 m and
  wrongly keep it. Colfax's name is 363 px (~667 m) away and keeps its end label.

`showRouteEnds` (main.js) re-checks while the sheet tiles load: it polls until
the station set is unchanged across two polls, or every end is dropped, capped
at 90 polls. The source query is request-token guarded, so a later pick replaces
an earlier answer.

## Evidence

- **Tests, job 1607** (`test-red.txt`, `test.txt`): red first - the new tests
  against main's `route-ends.js`, which has no near helper (1 failing test file);
  green after - **6/6 pass**.
- **Before, v8 debug dumps** (`before/`, from `mac/331-route-ends-diag19`):
  - Union z16: the route-end `"Union Station"` is still rendered while a
    station name `"Union Station"` is **44 px** away (~81 m at z16).
  - Colfax z16: the end `"Colfax Station"` is kept, station text `"Colfax"` at
    **363 px** (~667 m).
  - Route A Union z16: end present, station 23 px (~42 m).

## The settle counter that lied

diag20's capture reported `settled 6`, but it counted route ends from a GeoJSON
source's private `_data.features`, which is empty even while the label renders.
That count was invalid and has been removed. `capture.mjs` now records the
rendered end names (the truth), the active drawing id, each sheet source's
station count, the near ends and the elapsed time, and it waits until that
rendered state is stable. A route-end that is still within the product's radii
of a station name counts as unsettled, so the shot is not taken on a duplicate.

## Route ends in the one lettering plan (2026-12-17)

The page no longer decides. `route-end` is now a kind of the build's lettering
plan (`scripts/lib/lettering-plan.mjs`, `routeEndLabels`; decision
`docs/decisions/2026-12-17-331-route-end-plan.md`):

- **Per-route end tracks.** Every end of every route in `directory.json` is one
  track (`route-end:<mode>:<route>:<end>#n`) with a stop on each drawing that
  names it.
- **Duplicate-with-station-name suppression.** Same two radii as above, judged
  on each drawing against the station names that show *while that route is
  picked* (the page's `alt`/`under`/`railAlt`/`railUnder`/`edge` tags). The
  track ends with `yields` naming the station; a later stop is a new track with
  that one as parent and the reason it came back.
- **Planned side.** Kept from the drawing before unless covered, then the first
  clear side, with its own `sideWhy`. The route's other end is a hard limit;
  sheet lettering is a preference (an end with no clear side is `crowded`,
  listed by `check:plan`).
- The build writes `public/data/route-ends.json`; the page draws the active
  drawing's planned ends with that side as `text-anchor`, swaps them at a
  drawing handover, and keeps the 90-poll check only for a route the plan has
  no entry for. In-use cost: one id comparison per `zoom` event, one `setData`
  per handover; no polling on a planned pick.

### After-captures (own build of `981a8888d`, Apple M2 Pro Metal, job 1709)

Fixed `judgeAfterRows` harness (#855), 390x844 @2x, z16, light and dark:

| shot | light | dark | rendered ends |
| --- | --- | --- | --- |
| route 15, Union | pass | pass | none (Union dropped) |
| route 15, Colfax | pass | pass | `Colfax Station` (station name 363 px away) |
| line A, Union | pass | pass | none (Union dropped) |

PNGs, `manifest.json` and per-shot debug dumps are in `after/`. Read by eye:
Colfax's end sits under its point, clear of the street name and route list;
at Union only the station's own "Union Station" names the place.
`after/planned-ends-15-A.json` holds the plan's tracks for both routes: Union
yields to the station name from z13 on (route 15 and line A); line A's Union
end comes back on the z15 drawing only, where the name sits farther than the
radii, with that reason recorded; Denver Airport yields from z10.

### check:plan

On the job 1709 build `check:plan` failed on two faults this change made:
routes 1 and 14 at z8.75 had no side clear of the sheet lettering, so the
second end kept its side on top of the first. Fixed in `ff3adc195` (other end
is a hard limit) with a test; rerun on a fresh own build of `b0ffe23b6` (job 1716, `after/check-plan-fixed.txt`): **exit 0**, 0 overlaps, 0 unrecorded changes, 0 unexplained side changes; route ends 278 tracks, 1704 placements, 67 handed to a station name, 84 crowded placements (listed), **0 on their own route's other end**. Plan tests on that built data: 69/69 (`after/test-built-fixed.txt`).

Tests: job 1712 ran the whole suite (2029/2030; the one failure was the new
test's `''` vs `false`, fixed in `860be860e`); job 1713 24/24 on the touched
files.

### Not covered

- The radii are judged at each drawing's own zoom, not the fractional zoom the
  page shows it at; near a handover the on-screen distance differs by up to
  the band's scale.
- Safari/WebKit and desktop widths were not captured (Chromium phone only).
- The dimmed, part-covered "Union Station" under the bus concourse in the
  Union captures is the station's own lettering during a pick (no route end is
  rendered there); it predates this change and is not touched here.

## Unrelated finding

The diag21 build on GitHub had no `basenames.json`, and `check:plan` reported 3
unrecorded gave-way changes. Neither comes from this change (route ends are a
runtime layer and none of that code is touched); it blocked the capture step in
that job, which is why `check:plan` is now recorded but not fatal for captures.

## Principles

- **4 - Every label clearly belongs to one thing.** A route-end label that
  repeats a station name a few pixels away reads as a second place.
- **5 - The map is calm, not crowded.** The copy earns nothing the station name
  does not already say.
