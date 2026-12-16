# #331 route-end labels: diagnosis and smallest slice

Evidence: own-build captures by mac-job 1462's predecessor run (diag6, GitHub
Linux runner; pick applied by hash `#z/lat/lon/bus/15`, card and highlighted
route visible). Read myself: route15 Union z12/z16, other end (Colfax
Station) z16, route A airport z16 (blank — python static server cannot serve
PMArchive range tiles the early-tile set lacks; harness gap, not map
evidence). Manifest waitForFunction timed out on Linux GL, but screenshots
rendered after the timeout with pick state applied.

## What the pictures show

- **Union z12 (#15 picked):** one "Union Station" station name with chips at
  the bar; no route-end copy visible (cooperative placement yielded it).
- **Union z16 (#15 picked):** the station name at the bar **and a second
  "Union Station"** under the bus concourse stop — the route-end label at the
  directory's terminus point. Two identical labels a few pixels apart say
  Union Station; neither is tied to the 15's highlighted line end more than
  the other.
- **Colfax Station z16 (15's far end):** a single "Colfax Station" below the
  line, clear of it. The end and the station name coincide; only one draws.

Route-end labels are also the one lettering kind absent from the lettering
plan (`lettering-plan.mjs` KINDS); their side is re-chosen at runtime by
MapLibre variable-anchor placement, never chosen once jointly.

## Principles

- **4 — "Every label clearly belongs to one thing."** The duplicate Union
  labels fail this: a rider cannot tell which belongs to the station and
  which to the picked route's end, and they read as two places.
- **5 — "The map is calm, not crowded."** The second copy earns nothing the
  station name 200px away does not already say.
- **6 — "The map looks designed by a person."** Runtime anchor choice is
  per-drawing/per-camera; the same end can sit on different sides as the
  drawing changes, unlike every planned label.

## Smallest plan-consistent slice (this change)

Drop a route-end feature when a station name drawn in the current drawing
already names that end (`withoutStationEnds`, compared on the shortened
card form). Non-station ends keep their label; the station name carries
station termini. Renderer-side only; the plan is untouched (route-ends are a
picked-route runtime layer, and per-route tracks for every route would be
the larger, non-smallest step). `check:plan` is rerun in the verification
job to confirm the plan itself is unchanged.

Before: diag6 PNGs in this folder. After: recapture in the verification job
(z16 Union must show one "Union Station"; Colfax other end must keep its
single label; a non-station end must keep its end label).

## Addendum: first attempt regressed Colfax, rule tightened

Job 1490 (v1: drop by name anywhere in the drawing) fixed Union z16 — read
myself: one "Union Station" — but Colfax Station z16 lost its only label:
that label was the route-end itself, and no station name is drawn there at
z16 (source features exist; the rendered name layer does not show it).
V2 therefore drops an end only when a **rendered** station name of the same
shortened form sits within 240 screen px of the end point. Union (rendered
name at the bar, end at the concourse) still drops; Colfax keeps its end
label. Recapture is in job diag8.

## Addendum 2: v2 timing miss at Union

Job 1500 (v2 proximity on rendered names): Colfax correct (label kept),
tests 5/5 and check:plan pass (evidence files in this folder), but Union
z16 duplicate returned — `queryRenderedFeatures` ran at pick time before
the station names were placed. V3 re-applies the filter on map idle.

## Addendum 3: v3 (idle retry on rendered names) still missed Union

Job 1538: Colfax correct, Union duplicate back. Rendered-feature queries
at pick time and on idle both failed to see the placed Union station name
in this harness. V4 uses source station-name features (timing-independent)
with the same 240 px screen-proximity rule; Colfax's protection now comes
from distance (its station is ~200 m from the directory end point), not
from rendered visibility.

## Addendum 4: v4 proximity radius missed Union

Job 1543 (source features, 240 px): Union duplicate back — the station-name
feature geometry sits at the label anchor, >240 px from the directory end
point at z16. V5 keeps source features, adds key-slot.js's shown-under-pick
test (inlined) and a 600 px radius.

## Addendum 5: v5 shown test excluded Union itself

Job 1551: Union duplicate back. Hypothesis: key-slot's under/alt test
excludes Union's name feature because the picked 15 runs under it, even
though the name still draws. V6 keeps only the edge exclusion; the capture
now also dumps matching station-name source features (debug-*.json) so the
discriminator is read from data, not guessed.

## Addendum 6: root cause was timing, not the filter predicates

Bundle inspection (diag12 first.js) shows the v6 filter present and
correct. The failure is sequencing: the pick-time source query runs before
the sheet tiles load, and `map.once('idle')` registered afterwards never
fires because idle already happened. V7 retries applyEnds on timers
(600/1800/3500 ms) plus idle; each pass is idempotent.

## Addendum 7: v7 retries too short; proximity now in metres

Diag15 (v7, retries to 3.5 s): Union duplicate back — sheet tiles had not
loaded within 3.5 s in this harness (debug dumps at ~60 s see them).
V8 retries to 30 s and measures nearness in metres (150 m): debug data
puts Union's station feature ~45 m from the directory end point and
Colfax's ~330 m from its end, so the threshold separates them at any zoom.

## Addendum 8: debug3 measurements; retries extended to 60 s

In-page replication (diag17): Union end to station feature 44 px at z16
(~80 m); Colfax end to its station feature 363 px (~660 m) — the 150 m
rule separates them cleanly. The same queries succeed at ~60 s in the
harness but not by 30 s, so retries now run to 60 s (idempotent; on the
real server tiles arrive in well under a second).

## Addendum 9: polling until station data arrives

Diag18/v9 (fixed timers to 60 s from pick resolution): still missed —
the timers start at directory resolution, and in this harness the sheet
tiles arrive after them. V10 polls applyEnds every second (max 90) until
the station query returns features, request-token guarded. Debug3
measurements stand: Union 44 px/~80 m, Colfax 363 px/~660 m.
