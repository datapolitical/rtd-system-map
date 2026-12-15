# Rider journeys run (2026-12-15T06-23-00-386Z)

- Seed: 333; theme: light; viewport: 390x844 Chromium
- Simulated rider time (GTFS tasks): 2026-12-15T17:07:00.000Z; C2 graded at its driving instant
- Base: http://127.0.0.1:8788; map built: 2026-12-14T19:45:13.767Z
- GTFS feed: Sep26-37484-25-26-20261211-135420 (f10f761ad8f7…)
- Results: C3=right

Verdicts are sorted confident-wrong first (#66). Each task shows the map's transcribed answer against the answer key.

## C3 — right · Daily commuter

Prompt: What time is the last trip tonight from Peoria St & Del Mar Cir N?

Finish line: Read the last departure time from this stop tonight.

Map's answer: {"clock":"00:30"}

Answer key expected: {"clock":"24:30","seconds":88221,"routeName":"121","direction":"1","headsign":"Nine Mile via Peoria","serviceDate":"20261215"}

Grader detail: {"verdict":"right","taskId":"C3","kind":"last-departure","severity":null,"diffSeconds":21,"expected":{"clock":"24:30","seconds":88221,"routeName":"121","direction":"1","headsign":"Nine Mile via Peoria","serviceDate":"20261215"},"got":{"clock":"00:30"}}

Notes: card’s last trip: 00:30 (after midnight); line read: “121 to Nine Mile via Peoria, 12:30am (after midnight)”

Trace (3 steps, 41s):

- s1 open the map — 390x844, light, clock held at 2026-12-15T17:07:00.000Z [shots/C3-s01-open.png]
- s2 search “15927” — chose “Peoria St & Del Mar Cir N, Stop 15927, Southbound” [shots/C3-s02-search.png]
- s3 read the stop card’s last-trip line — last-trip line: “Last trip tonight: 121 to Nine Mile via Peoria, 12:30am (after midnight)”; rows: 2 [shots/C3-s03-card.png]
