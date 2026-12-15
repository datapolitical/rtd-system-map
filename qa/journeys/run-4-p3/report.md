# Rider journeys run (2026-12-15T06-59-16-109Z)

- Seed: 333; theme: light; viewport: 390x844 Chromium
- Simulated rider time (GTFS tasks): 2026-12-15T17:07:00.000Z; C2 graded at its driving instant
- Base: http://127.0.0.1:8788; map built: 2026-12-14T19:45:13.767Z
- GTFS feed: Sep26-37484-25-26-20261211-135420 (f10f761ad8f7…)
- Results: P3=right

Verdicts are sorted confident-wrong first (#66). Each task shows the map's transcribed answer against the answer key.

## P3 — right · Occasional trip planner

Prompt: Near Sheridan Blvd & W 35th Ave: is there a bus or train every 15 minutes or better at weekday noon? At 9 pm? Answer yes or no for each.

Finish line: Yes/no for 15-min-or-better service at noon and at 9 pm.

Map's answer: {"noon":false,"evening":false}

Answer key expected: {"noon":false,"evening":false}

Grader detail: {"verdict":"right","taskId":"P3","kind":"composite","severity":null,"parts":[{"from":"noon","kind":"yes-no","verdict":"right","detail":null},{"from":"evening","kind":"yes-no","verdict":"right","detail":null}],"expected":{"noon":false,"evening":false},"got":{"noon":false,"evening":false}}

Notes: noon: 51=30 min (51: every 30 min (Weekdays, 9am to 3pm)); 9 pm: 51=43 min (51: every 43 min (Weekdays, 7 to 10pm)); each route was opened by search and read from its week panel; the panel is route-wide, the key measures at this stop in a one-hour window, so a route that runs less often here (or changes rate inside a window) could differ

Trace (4 steps, 26s):

- s1 open the map — 390x844, light, clock held at 2026-12-15T17:07:00.000Z [shots/P3-s01-open.png]
- s2 search “16468” — chose “Sheridan Blvd & W 35th Ave, Stop 16468, Northbound” [shots/P3-s02-search.png]
- s3 read the stop card: which routes serve this stop — routes: 51 [shots/P3-s03-card.png]
- s4 read route 51's week panel: noon and 9 pm — headline: Every 30 min weekdays, 9am to 3pm; rows: Weekdays, 6 to 9am: Every 30 min; Weekdays, 3 to 6pm: Every 30 min; Weekdays, 7 to 10pm: Every 43 min; Saturday, 9am to 3pm: Every 30 min; Sunday, 9am to 3pm: Every 30 min → noon every 30 min (Weekdays, 9am to 3pm), 9 pm every 43 min (Weekdays, 7 to 10pm) [shots/P3-s04-panel.png]
