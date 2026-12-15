# Rider journeys — Run 6: R1, the Sunday network (#333)

Seed 333, Chromium 390×844, light. Rider time Tuesday 2026-12-15 10:07
America/Denver, held with Playwright's clock, so R1's Sunday is 2026-12-20.
Ran as queue job 1181 (`mac/333-r1-journey`) on GitHub macOS, after the tiles
were recut and the opening view restamped so the served build matches itself.

- Machine evidence: `run-6-r1/` (`report.md`, `results.json`, three shots,
  `site.log`).

## R1 — wrong (severity: false information)

Prompt: *Show the Sunday network: which lines run every 30 minutes or
better at midday on Sunday? List them.*

Rider path: open the Key and pick Sunday (the map redraws every line for
that day), then work through the route directory: search each route, open
its card, unfold “Times through the week”, and read the Sunday row. 131
routes were read in 431 s; 99 stated a Sunday headway and 42 were 30 minutes
or better as the cards stated them.

| | Map (read off 131 cards) | Answer key (GTFS) |
|---|---|---|
| Routes at 30 min or better | 42, including **FF** | 43, including **FF1** and **JUMP** |

Verdict **wrong**: the grader reports `missing: [ff1, jump]`, `extra: [ff]`.

**Why it is wrong (two separate discrepancies, neither hidden):**
- **FF vs FF1** — the map draws the Flatiron Flyer family as one line, FF,
  and its card says “Every 30 min”; the key's GTFS route is FF1 (also 30
  min). This is the family-grouping naming difference already recorded for
  V3 in [RUN-3.md](RUN-3.md), not a driver error: the rider can only see the
  name the map draws.
- **JUMP** — the map's card says “Every 35 min” on Sunday, while the key
  computes 29 min for JUMP in the Sunday midday window. That is a real
  map/key disagreement at the 30-minute boundary: a rider planning on the
  map would be told JUMP is not a 30-minute line when the key says it is.
  Worth its own issue; it is not smoothed over by changing the grader.
- Two routes could not be opened at all: **131** and **D** returned no route
  result in search. D is the already-filed missing D line; 131 is not in the
  key's Sunday list, so it does not change the verdict, but a rider cannot
  search it either.

**Pictures read (all three, by me):**
- `shots/R1-s01-open.png`: the light map draws its transit lines and names
  (no blank bands), so the run is on a real drawing.
- `shots/R1-s02-sunday.png`: the Key is open and its time line reads
  “Showing Sunday, 9am to 3pm”, with Sunday picked.
- `shots/R1-s03-result.png`: the last route card after the sweep, with the
  folded panel opened.

**Driver limitation, recorded.** The map states one route-level Sunday
figure (built from the feed at build time); the key measures the next
Sunday after the run instant. If RTD's Sunday service changes between
those dates, the two are answering slightly different timetables. The FF
and JUMP differences above are not explained by that alone (FF is a naming
difference, and JUMP differs inside one timetable), but a future run should
compare against the build's own service date to rule it out.
