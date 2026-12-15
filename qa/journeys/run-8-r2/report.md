# Rider journeys run (2026-12-15T07-55-44-371Z)

- Seed: 333; theme: light; viewport: 390x844 Chromium
- Simulated rider time (GTFS tasks): 2026-12-15T17:07:00.000Z; C2 graded at its driving instant
- Base: http://127.0.0.1:8788; map built: 2026-12-14T19:45:13.767Z
- GTFS feed: Sep26-37484-25-26-20261211-135420 (f10f761ad8f7…)
- Results: R2=wrong

Verdicts are sorted confident-wrong first (#66). Each task shows the map's transcribed answer against the answer key.

## R2 — wrong (severity: false information) · Service researcher / advocate

Prompt: Which lines at Union Station run every 15 minutes or better at weekday noon? List them.

Finish line: List routes with a weekday midday headway of 15 minutes or better at the hub station.

Map's answer: ["0","15","15L","A","C","E","FF","FreeRide","G","W"]

Answer key expected: {"routes":["0","15","15L","A","C","E","FF1","FreeRide","G","W"],"detail":[{"routeId":"0","routeName":"0","headwayMinutes":15},{"routeId":"15","routeName":"15","headwayMinutes":10},{"routeId":"15L","routeName":"15L","headwayMinutes":10},{"routeId":"A","routeName":"A","headwayMinutes":15},{"routeId":"101C","routeName":"C","headwayMinutes":15},{"routeId":"101E","routeName":"E","headwayMinutes":15},{"routeId":"FF1","routeName":"FF1","headwayMinutes":15},{"routeId":"FREE","routeName":"FreeRide","headwayMinutes":3},{"routeId":"113G","routeName":"G","headwayMinutes":15},{"routeId":"103W","routeName":"W","headwayMinutes":15}]}

Grader detail: {"verdict":"wrong","taskId":"R2","kind":"route-list","severity":"false information","missing":["ff1"],"extra":["ff"],"expected":{"routes":["0","15","15L","A","C","E","FF1","FreeRide","G","W"],"detail":[{"routeId":"0","routeName":"0","headwayMinutes":15},{"routeId":"15","routeName":"15","headwayMinutes":10},{"routeId":"15L","routeName":"15L","headwayMinutes":10},{"routeId":"A","routeName":"A","headwayMinutes":15},{"routeId":"101C","routeName":"C","headwayMinutes":15},{"routeId":"101E","routeName":"E","headwayMinutes":15},{"routeId":"FF1","routeName":"FF1","headwayMinutes":15},{"routeId":"FREE","routeName":"FreeRide","headwayMinutes":3},{"routeId":"113G","routeName":"G","headwayMinutes":15},{"routeId":"103W","routeName":"W","headwayMinutes":15}]},"got":["0","15","15L","A","C","E","FF","FreeRide","G","W"]}

Notes: 10 of 20 station lines at 15 min or better at weekday midday; readings: W: Every 15 min weekdays, 9am to 3pm; B: Every 60 min weekdays, 9am to 3pm; E: Every 15 min weekdays, 9am to 3pm; A: Every 15 min weekdays, 9am to 3pm; G: Every 15 min weekdays, 9am to 3pm; C: Every 15 min weekdays, 9am to 3pm; N: Every 30 min weekdays, 9am to 3pm; 0: Every 15 min weekdays, 9am to 3pm; 9: Every 60 min weekdays, 9am to 3pm; 15: Every 10 min weekdays, 9am to 3pm; 15L: Every 10 min weekdays, 9am to 3pm; 19: Every 30 min weekdays, 9am to 3pm; 23: Rush hours only; 83L: Every 30 min weekdays, 9am to 3pm; 120X: Every 30 min weekdays, 9am to 3pm; FF: Every 15 min weekdays, 9am to 3pm; FreeRide: Every 3 min weekdays, 9am to 3pm; LD1: A few trips a day; LX2: Rush hours only; MetroRide: A few trips a day; station-anchored: the area is the station card’s own lines, matching the key’s 250 m stop cluster; a line at a nearby separate stop is a genuine map/key gap, recorded rather than smoothed over

Trace (5 steps, 114s):

- s1 open the map — 390x844, light, clock held at 2026-12-15T17:07:00.000Z [shots/R2-s01-open.png]
- s2 search “Union” — chose “Union Station, Rail station, A, B, C, E, G, N, W” [shots/R2-s02-search.png]
- s3 expand “All departures and lines” — chips before expand: A (rail), B (rail), C (rail), E (rail), G (rail), N (rail), W (rail) [shots/R2-s03-expanded.png]
- s4 read the lines on the Union Station card — lines at the station: W (rail), B (rail), E (rail), A (rail), G (rail), C (rail), N (rail), 0 (bus), 9 (bus), 15 (bus), 15L (bus), 19 (bus), 23 (bus), 83L (bus), 120X (bus), FF (bus), FreeRide (bus), LD1 (bus), LX2 (bus), MetroRide (bus) [shots/R2-s04-card.png]
- s5 read each station line’s weekday midday frequency — 20 lines read; 16 stated a midday headway; 10 are 15 min or better: 0, 15, 15L, A, C, E, FF, FreeRide, G, W [shots/R2-s05-result.png]
