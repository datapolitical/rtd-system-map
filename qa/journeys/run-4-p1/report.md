# Rider journeys run (2026-12-15T05-19-14-243Z)

- Seed: 333; theme: light; viewport: 390x844 Chromium
- Simulated rider time (GTFS tasks): 2026-12-15T17:07:00.000Z; C2 graded at its driving instant
- Base: http://127.0.0.1:8788; map built: 2026-12-14T19:45:13.767Z
- GTFS feed: Sep26-37484-25-26-20261211-135420 (f10f761ad8f7…)
- Results: P1=right

Verdicts are sorted confident-wrong first (#66). Each task shows the map's transcribed answer against the answer key.

## P1 — right · Occasional trip planner

Prompt: I'm near Sable Blvd & 4th Ave (about a 5-minute walk around it). What is the most frequent bus route here at midday, and when is its next departure from the nearest stop serving it?

Finish line: Name the most frequent bus route within a 5-minute walk, and its next departure.

Map's answer: {"route":["15L"],"clock":"10:14"}

Answer key expected: {"route":["15L"],"clock":{"clock":"10:14","seconds":36844},"headwayMinutes":16}

Grader detail: {"verdict":"right","taskId":"P1","kind":"composite","severity":null,"parts":[{"from":"route","kind":"route-list","verdict":"right","detail":null},{"from":"clock","kind":"next-departure","verdict":"right","detail":null}],"expected":{"route":["15L"],"clock":{"clock":"10:14","seconds":36844},"headwayMinutes":16},"got":{"route":["15L"],"clock":"10:14"}}

Notes: most frequent row on the card: 15L (every 10 min), next 10:14; all stated rates: 15L=10; the map card is for the one stop opened; the key counts every route within a 400 m walk, so a busier route a block away would be a real map/key gap, not a driver error

Trace (3 steps, 22s):

- s1 open the map — 390x844, light, clock held at 2026-12-15T17:07:00.000Z [shots/P1-s01-open.png]
- s2 search “16370” — chose “Sable Blvd & 4th Ave, Stop 16370, Northbound” [shots/P1-s02-search.png]
- s3 read the stop card: routes and how often each comes — rows: 15L: every 10 min · 10:14am, 10:24am [shots/P1-s03-card.png]
