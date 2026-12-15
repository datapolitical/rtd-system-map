# Rider journeys — Run 5: P3, the second of the remaining step-7 drivers (#333)

Seed 333, Chromium 390×844, light. Rider time Monday 2026-12-15 10:07
America/Denver, held with Playwright's clock. Ran as queue job 1182
(`mac/333-p3-journey`) on GitHub's runner, after the tiles were recut and
the opening view restamped so the served build matches itself.

- Machine evidence: `run-4-p3/` (`report.md`, `results.json`, four shots).

## P3 — right

Prompt: *Near Sheridan Blvd & W 35th Ave: is there a bus or train every
15 minutes or better at weekday noon? At 9 pm? Answer yes or no for each.*

| | Map (read off the week panel) | Answer key (GTFS) |
|---|---|---|
| Noon | **no** — route 51, every 30 min (Weekdays, 9am to 3pm) | **no** — 30 min at this stop |
| 9 pm | **no** — route 51, every 43 min (Weekdays, 7 to 10pm) | **no** — no 15-or-better service |

Verdict **right** (composite: noon right, evening right). 26 s, one stop
opened and one route read, no page errors.

**Pictures read (all four, by me):**
- `shots/P3-s01-open.png`: the map draws its transit lines and names (no
  blank bands; a pixel count finds 5.7 % strongly coloured pixels), so
  the run is on a real drawing.
- `shots/P3-s02-search.png`: typing `16468` lists
  “Sheridan Blvd & W 35th Ave · Stop 16468 · Northbound”; the rider picks it.
- `shots/P3-s03-card.png`: the stop card names **51** as the one route here.
- `shots/P3-s04-panel.png`: route 51's “Times through the week” reads
  Every 30 min for weekdays 6 to 9am, 9am to 3pm and 3 to 6pm, Every 43 min
  for 7 to 10pm, and 30 min on Saturday and Sunday.

**Adjudication.** Both answers are real agreements, not a coincidence of
the driver's pick: the key measures route 51 at this stop in a one-hour
window from 12:00 and 21:00, and the map's own rows say 30 min at noon and
43 min at 9 pm, both worse than 15. The panel is route-wide while the key
is per stop, so a route that runs less often here (or changes rate inside
a window) could differ; recorded as a driver limitation, not hidden.

A second local run exercised the **yes** branch: seed 21, 30th Ave & Sable
Blvd (stop 10817), route 153 states every 15 min at noon and 30 min at
9 pm; graded `right` against the key's `{noon: true, evening: false}`.
