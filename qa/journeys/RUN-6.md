# Rider journeys — Run 6: R2, the downtown 15-minute network (#333)

Seed 333, Chromium 390×844, light. Rider time Monday 2026-12-15 10:07
America/Denver, held with Playwright's clock. Ran as queue job 1183
(`mac/333-r2-journey`) on the GitHub runner, after the tiles were recut and
the opening view restamped so the served build matches itself.

- Machine evidence: `run-6-r2/` (`report.md`, `results.json`, four shots).
- Rider path: open the map, search Union Station, centre the downtown view
  at zoom 13 (the 2 km radius fits across a phone), open **“List what’s in
  view”**, then open each listed line's card and read its weekday midday
  figure (“Every N min weekdays, 9am to 3pm”).

## R2 — wrong

Prompt: *Which lines run every 15 minutes or better within about 2 km of
Union Station at weekday noon? List them.*

| | Map (read off the cards) | Answer key (GTFS) |
|---|---|---|
| 15 min or better | 0, **0L**, 15, 15L, 16, 43, A, C, E, **FF**, FreeRide, G, W | 0, 15, 15L, 16, **31**, 43, A, C, E, **FF1**, FreeRide, G, W |

Verdict **wrong** · 42 lines read · 219 s · no page errors. Grader detail:
missing `31`, `FF1`; extra `0L`, `FF`.

**Pictures read (all four, by me):**
- `shots/R2-s01-open.png`: the map draws its transit lines and names (no
  blank bands), so the run is on a real drawing.
- `shots/R2-s02-search.png`: typing `Union` lists “Union Station, Rail
  station, A, B, C, E, G, N, W”; the rider picks it.
- `shots/R2-s03-downtown.png`: the downtown view with the in-view list.
- `shots/R2-s04-result.png`: a line's card with its “Times through the week”
  panel open.

**Adjudication, line by line against the feed (not the driver's claim):**
- **0L extra** — its nearest stop is 2012 m from the hub, 12 m outside the
  key's 2 km circle. The rider's view is a rectangle, not a circle, so a line
  just past the radius is listed. A viewport artifact, not a map fault.
- **FF vs FF1** — the map groups the Flatiron Flyer family under one `FF`
  chip; GTFS names the variant `FF1`. The card states 15 min, which agrees
  with FF1's 15, so the rider reads the right frequency under a family name.
  This is the same grouping recorded for V3 in Run 3, not a new fault.
- **31 missing** — its nearest stop is 1911 m from the hub and it runs every
  10 min, yet it is absent from the in-view list at zoom 13 while many other
  buses are listed. Either its line is drawn only on another sheet of the
  active drawing or it is genuinely not drawn there; a rider looking
  downtown would not see it. Recorded as a finding to check, not silently
  dropped.

**Severity note.** The harness ranks a `wrong` route-list as *false
information* by default. Here nothing on the map was false: the list was
incomplete (31) and one line outside the radius was included (0L), with a
family name (FF). The rider consequence is *incomplete*, not *false*, so
this verdict should not be read as the map stating a wrong fact.

## What this run does and does not prove

- It proves the R2 path runs end to end: the downtown in-view list is a
  rider surface, each line's card states its weekday midday figure, and the
  grader compares the set against GTFS.
- It does **not** prove the 2 km circle is exactly answerable from a rider
  surface. A phone view is a tall rectangle; a circle of radius 2 km cannot
  be matched by it, so the set can have lines just outside (0L) and can miss
  a line at a corner (31 here is inside the radius but not listed).
- The exact-radius key and the rider's rectangular view are the open
  question this run exposes. A later decision could anchor R2 on the Union
  Station card (one place, but only the lines at the station) or define the
  area as the downtown view itself; both change the task, so neither is
  done here.

**Principles this serves** (`docs/principles.md`): **1, Nothing a rider
acts on is wrong** (“which line, which station, how often, where it goes”)
— every frequency is graded against RTD's own timetable, never the map's
claim, and a line the view leaves out is reported as missing; and **2, It
is a pleasure to use, and everything can be read** — the answer comes from
one readable list and each card's stated figure, and what the rider cannot
see is named rather than assumed.
