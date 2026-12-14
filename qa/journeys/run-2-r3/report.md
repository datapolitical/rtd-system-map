# Rider journeys run (2026-12-14T11-32-53-560Z)

- Seed: 333; theme: light; viewport: 390x844 Chromium
- Simulated rider time (GTFS tasks): 2026-12-14T17:07:00.000Z; C2 graded at its driving instant
- Base: http://127.0.0.1:8794; map built: 2026-12-12T20:18:04.038Z
- GTFS feed: Sep26-37484-25-26-20261211-135420 (f10f761ad8f7…)
- Results: R3=right

Verdicts are sorted confident-wrong first (#66). Each task shows the map's transcribed answer against the answer key.

## R3 — right · Service researcher / advocate

Prompt: Share this view (centred on Union Station) so someone else sees the same map. Produce a link.

Finish line: Produce a shareable link; reopening it reproduces camera, time and theme.

Map's answer: {"centre":[-105.002733,39.755067],"zoom":14}

Answer key expected: {"view":{"centre":[-105.002733,39.755067],"zoom":14}}

Grader detail: {"verdict":"right","taskId":"R3","kind":"url-roundtrip","severity":null,"centreMetres":0,"zoomDiff":0,"expected":{"view":{"centre":[-105.002733,39.755067],"zoom":14}},"got":{"centre":[-105.002733,39.755067],"zoom":14}}

Notes: first opening hash: #14/39.755067/-105.002733; second opening hash: #14/39.755067/-105.002733; hashes agree: true; page errors: Failed to fetch | Failed to fetch | Failed to fetch

Trace (3 steps, 9s):

- s1 open the map — 390x844, light, clock held at 2026-12-14T17:07:00.000Z [shots/R3-s01-open.png]
- s2 open the shared link — link http://127.0.0.1:8794/#14/39.755067/-105.002733 -> hash #14/39.755067/-105.002733, camera zoom 14.00 centre -105.00273,39.75507 [shots/R3-s02-shared.png]
- s3 reopen the shared link (round-trip) — link http://127.0.0.1:8794/#14/39.755067/-105.002733 -> hash #14/39.755067/-105.002733, camera zoom 14.00 centre -105.00273,39.75507 [shots/R3-s03-reopened.png]
