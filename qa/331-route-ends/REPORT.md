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

## Pending

The after-capture: diag22 (job 1615) failed at the runner level with no
artifacts. Expected from the fix: Union z16 end dropped, route A Union end
dropped, Colfax end kept. The PNGs are for the orchestrator to look at; the
manifest and debug dumps are the machine-checkable evidence.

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
