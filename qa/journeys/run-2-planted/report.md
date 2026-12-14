# Rider journeys run (2026-12-14T11-30-44-538Z)

- Seed: 333; theme: light; viewport: 390x844 Chromium
- Simulated rider time (GTFS tasks): 2026-12-14T17:07:00.000Z; C2 graded at its driving instant
- Base: http://127.0.0.1:8794; map built: 2026-12-12T20:18:04.038Z
- GTFS feed: Sep26-37484-25-26-20261211-135420 (f10f761ad8f7…)
- Results: C1=wrong

Verdicts are sorted confident-wrong first (#66). Each task shows the map's transcribed answer against the answer key.

## C1 — wrong (severity: false information) · Daily commuter

Prompt: At Sheridan Blvd & W 35th Ave (stop 16468), read the next departure — which route, and at what time?

Finish line: Name the next departure's time for its route and direction.

Map's answer: "10:32"

Answer key expected: {"tripId":"116066243","routeId":"51","routeName":"51","direction":"0","headsign":"US36 & Sheridan","seconds":37557,"clock":"10:25","serviceDate":"20261214"}

Grader detail: {"verdict":"wrong","taskId":"C1","kind":"next-departure","severity":"false information","diffSeconds":363,"expected":{"tripId":"116066243","routeId":"51","routeName":"51","direction":"0","headsign":"US36 & Sheridan","seconds":37557,"clock":"10:25","serviceDate":"20261214"},"got":"10:32"}

Notes: page errors: Failed to fetch | Failed to fetch | Failed to fetch

Trace (3 steps, 8s):

- s1 open the map — 390x844, light, clock held at 2026-12-14T17:07:00.000Z [shots/C1-s01-open.png]
- s2 search “16468” — chose “Sheridan Blvd & W 35th Ave, Stop 16468, Northbound” [shots/C1-s02-search.png]
- s3 read the stop card — card rows: 51 to US36 & Sheridan 10:32am, 11:02am [shots/C1-s03-card.png]
