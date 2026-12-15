# Rider journeys — Run 7: R2, redefined station-anchored (#333)

Seed 333, Chromium 390×844, light. Rider time Monday 2026-12-15 10:07
America/Denver, held with Playwright's clock. No map drawing changed: this
run changes the task, the answer key and the driver only.

## Why the task changed

The earlier R2 asked for every line within **2 km of Union Station**. On a
390 px phone at zoom 13 the map is only **2865 m wide (half 1432 m)**, so a
2 km circle does not fit across the screen; it fits at about **zoom 12.5**.
A phone view is also a rectangle, so even when the circle fits the view can
include lines outside the radius and miss lines inside a corner. That is a
task-definition defect, not a map fault.

R2 is now **station-anchored**: *"Which lines at Union Station run every 15
minutes or better at weekday noon? List them."* The rider opens the Union
Station card, expands "All departures and lines", and reads each line's
weekday midday figure. The answer key counts routes at the station's own
stops plus stops within 250 m, with a 9am–3pm weekday headway of 15 minutes
or better.

## Run 7 — first station-anchored pass (`run-7-r2/`)

Queue job 1194 (`mac/333-r2-station`, evidence commit `90082fc7`).

- Map: 0, 15, 15L, A, C, E, FF, FreeRide, G, W
- Key: 0, 15, 15L, C, E, FF1, FreeRide, G, W
- Verdict **wrong** · 10 of 20 station lines at 15 min or better · 137 s

This pass exposed one more key gap: the Union Station card lists the **A**
line, but A's rail platform is outside the 250 m stop cluster, so the
250 m-only key omitted it. (The FF/FF1 difference is the known family
naming: the map draws one FF chip for the Flatiron Flyer family, GTFS names
the variant FF1.)

## Run 8 — station stops included in the key (`run-8-r2/`)

The key now includes every stop that belongs to the station itself, however
far apart its platforms are, plus the 250 m cluster. Queue job 1195
(`mac/333-r2-station-key`, evidence commit `fe1d0062`).

- Map: 0, 15, 15L, A, C, E, FF, FreeRide, G, W
- Key: 0, 15, 15L, A, C, E, FF1, FreeRide, G, W
- Verdict **wrong** · 10 of 20 station lines at 15 min or better · 114 s

Grader detail: `missing: [ff1]`, `extra: [ff]`. The only remaining
difference is the family name. The map's FF card states "Every 15 min
weekdays, 9am to 3pm", the same frequency the key computes for FF1, so the
rider reads the right frequency under a family name. The harness labels a
wrong route list *false information* by default, but nothing on the map is
false here: the rider consequence is a naming mismatch, and the exact
`wrong` verdict is kept rather than loosened.

## Pictures read (all five in each run, by me)

- `R2-s01-open.png`: the opening map draws its transit lines, names and
  station marks over 390×844, light theme.
- `R2-s02-search.png`: typing `Union` lists "Union Station, Rail station,
  A, B, C, E, G, N, W"; the rider picks it.
- `R2-s03-expanded.png` / `R2-s04-card.png`: the station card expanded to
  "All departures and lines", listing the 20 lines in the trace (the two
  captures are identical because both steps photograph the expanded card).
- `R2-s05-result.png`: a line card with "Times through the week" open and
  its weekday midday headline.

## Principles

From `docs/principles.md`, in priority order:

> 1. **Nothing a rider acts on is wrong:** which line, which station, how
>    often, where it goes. A drawing may be tidied; a fact may not.
> 2. **It is a pleasure to use, and everything can be read.** Second only
>    to the facts. Every pan, zoom and tap answers at once and stays smooth
>    on a mid-range phone; whatever a rider pans or zooms to is already
>    drawn; nothing makes them wait, hunt or tap twice.

Every frequency here is graded against RTD's timetable, never the map's
claim (Principle 1), and the answer comes from one readable card list with
taps and seconds recorded (Principle 2). The FF/FF1 name mismatch is where
Principle 1 still asks for the same fact under the same name.
