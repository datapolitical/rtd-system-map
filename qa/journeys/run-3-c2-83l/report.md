# Rider journeys run (2026-12-14T17-18-03-286Z)

- Seed: 333; theme: light; viewport: 390x844 Chromium
- Simulated rider time (GTFS tasks): 2026-12-15T17:07:00.000Z; C2 graded at its driving instant
- Base: http://127.0.0.1:8790; map built: 2026-12-12T20:18:04.038Z
- GTFS feed: Sep26-37484-25-26-20261211-135420 (f10f761ad8f7…)
- Results: C2=wrong

Verdicts are sorted confident-wrong first (#66). Each task shows the map's transcribed answer against the answer key.

## C2 — wrong (severity: false information) · Daily commuter

Prompt: Is anything wrong on route 83L right now? Name the alert, or say there is none.

Finish line: Name the active alert for the route, or correctly say none is active.

Map's answer: []

Answer key expected: {"alerts":[{"header":"Change at Nine Mile Station beginning Mon Nov 30 due to construction. ","description":"Construction areas will move around the garage. Please observe construction signs for available parking spots, top level parking will be open during this phase of construction. ","effect":8}]}

Grader detail: {"verdict":"wrong","taskId":"C2","kind":"alerts","severity":"false information","detail":"said no alert; the feed has one active","expected":{"alerts":[{"header":"Change at Nine Mile Station beginning Mon Nov 30 due to construction. ","description":"Construction areas will move around the garage. Please observe construction signs for available parking spots, top level parking will be open during this phase of construction. ","effect":8}]},"got":[]}

Notes: no alert mark drawn for route 83L; page errors: Failed to fetch | Failed to fetch | Failed to fetch

Trace (4 steps, 12s):

- s1 open the map — 390x844, light, real clock [shots/C2-s01-open.png]
- s2 turn Live on — alerts ride on Live marks; a rider checks the line there [shots/C2-s02-live-on.png]
- s3 search “83L” — chose “Route 83L, Cherry Creek / Parker Rd Limited, Every 30 min” [shots/C2-s03-search.png]
- s4 look for an alert mark on the line — no route alert mark for 83L (route marks drawn: 153, 8, 104L, ART, 72, 9, 12, 35, 204, 4) [shots/C2-s04-no-mark.png]
