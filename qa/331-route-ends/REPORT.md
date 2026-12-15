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
