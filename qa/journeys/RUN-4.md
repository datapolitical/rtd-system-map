# Rider journeys — Run 4: P1, the first of the remaining step-7 drivers (#333)

Seed 333, Chromium 390×844, light. Rider time Monday 2026-12-15 10:07
America/Denver, held with Playwright's clock. Ran as queue job 1169
(`mac/333-p1-journey-5`), after the tiles were recut and the opening view
restamped so the served build matches itself.

- Machine evidence: `run-4-p1/` (`report.md`, `results.json`, three shots).

## P1 — right

Prompt: *I'm near Sable Blvd & 4th Ave (about a 5-minute walk around it).
What is the most frequent bus route here at midday, and when is its next
departure from the nearest stop serving it?*

| | Map (read off the card) | Answer key (GTFS) |
|---|---|---|
| Most frequent bus | **15L**, every 10 min | **15L**, midday headway 16 min |
| Next departure | **10:14am** | **10:14** |

Verdict **right** (composite: route-list right, next-departure right).
One tap, 22 s, no page errors.

**Pictures read (all three, by me):**
- `shots/P1-s01-open.png`: the map draws its transit lines and names (no
  blank bands), so the run is on a real drawing.
- `shots/P1-s02-search.png`: typing `16370` lists
  “Sable Blvd & 4th Ave · Stop 16370 · Northbound”; the rider picks it.
- `shots/P1-s03-card.png`: the stop card reads **15L** to its headsign,
  **every 10 min**, with clocks **10:14am, 10:24am**.

**Adjudication.** The route and the clock both match the key, so this is a
real agreement, not a coincidence of the driver's pick. What the card states
is the rate **now** (the gap between this stop's next two trips), while the
task asks for the most frequent route **at midday**; here they agree (the
key's midday pick is also 15L), but the driver uses the now-rate as its
ranking, so a stop where the now-rate and the midday rate pick different
routes would grade the map on a question it was not asked. Recorded as a
driver limitation, not hidden.

The key counts every route within a 400 m walk of the place; the map card
is for the one stop opened. No busier route a block away appeared here
(the key's own best is at this stop's lines), so no map/key gap is implied.
