# Rider journeys run (2026-12-15T07-04-00-368Z)

- Seed: 333; theme: light; viewport: 390x844 Chromium
- Simulated rider time (GTFS tasks): 2026-12-15T17:07:00.000Z; C2 graded at its driving instant
- Base: http://127.0.0.1:8788; map built: 2026-12-14T19:45:13.767Z
- GTFS feed: Sep26-37484-25-26-20261211-135420 (f10f761ad8f7…)
- Results: R2=wrong

Verdicts are sorted confident-wrong first (#66). Each task shows the map's transcribed answer against the answer key.

## R2 — wrong (severity: false information) · Service researcher / advocate

Prompt: Which lines run every 15 minutes or better within about 2 km of Union Station at weekday noon? List them.

Finish line: List routes with a weekday midday headway of 15 minutes or better near downtown.

Map's answer: ["0","0L","15","15L","16","43","A","C","E","FF","FreeRide","G","W"]

Answer key expected: {"routes":["0","15","15L","16","31","43","A","C","E","FF1","FreeRide","G","W"],"detail":[{"routeId":"0","routeName":"0","headwayMinutes":15},{"routeId":"15","routeName":"15","headwayMinutes":10},{"routeId":"15L","routeName":"15L","headwayMinutes":10},{"routeId":"16","routeName":"16","headwayMinutes":10},{"routeId":"31","routeName":"31","headwayMinutes":10},{"routeId":"43","routeName":"43","headwayMinutes":15},{"routeId":"A","routeName":"A","headwayMinutes":15},{"routeId":"101C","routeName":"C","headwayMinutes":15},{"routeId":"101E","routeName":"E","headwayMinutes":15},{"routeId":"FF1","routeName":"FF1","headwayMinutes":15},{"routeId":"FREE","routeName":"FreeRide","headwayMinutes":3},{"routeId":"113G","routeName":"G","headwayMinutes":15},{"routeId":"103W","routeName":"W","headwayMinutes":15}]}

Grader detail: {"verdict":"wrong","taskId":"R2","kind":"route-list","severity":"false information","missing":["31","ff1"],"extra":["0l","ff"],"expected":{"routes":["0","15","15L","16","31","43","A","C","E","FF1","FreeRide","G","W"],"detail":[{"routeId":"0","routeName":"0","headwayMinutes":15},{"routeId":"15","routeName":"15","headwayMinutes":10},{"routeId":"15L","routeName":"15L","headwayMinutes":10},{"routeId":"16","routeName":"16","headwayMinutes":10},{"routeId":"31","routeName":"31","headwayMinutes":10},{"routeId":"43","routeName":"43","headwayMinutes":15},{"routeId":"A","routeName":"A","headwayMinutes":15},{"routeId":"101C","routeName":"C","headwayMinutes":15},{"routeId":"101E","routeName":"E","headwayMinutes":15},{"routeId":"FF1","routeName":"FF1","headwayMinutes":15},{"routeId":"FREE","routeName":"FreeRide","headwayMinutes":3},{"routeId":"113G","routeName":"G","headwayMinutes":15},{"routeId":"103W","routeName":"W","headwayMinutes":15}]},"got":["0","0L","15","15L","16","43","A","C","E","FF","FreeRide","G","W"]}

Notes: 13 of 42 in-view lines at 15 min or better at weekday midday; readings: A: Every 15 min weekdays, 9am to 3pm; B: Every 60 min weekdays, 9am to 3pm; C: Every 15 min weekdays, 9am to 3pm; E: Every 15 min weekdays, 9am to 3pm; G: Every 15 min weekdays, 9am to 3pm; N: Every 30 min weekdays, 9am to 3pm; W: Every 15 min weekdays, 9am to 3pm; 0: Every 15 min weekdays, 9am to 3pm; 0L: Every 15 min weekdays, 9am to 3pm; 1: Every 60 min weekdays, 9am to 3pm; 3L: Rush hours only; 6: Every 30 min weekdays, 9am to 3pm; 8: Every 30 min weekdays, 9am to 3pm; 9: Every 60 min weekdays, 9am to 3pm; 10: Every 20 min weekdays, 9am to 3pm; 15: Every 10 min weekdays, 9am to 3pm; 15L: Every 10 min weekdays, 9am to 3pm; 16: Every 10 min weekdays, 9am to 3pm; 19: Every 30 min weekdays, 9am to 3pm; 20: Every 30 min weekdays, 9am to 3pm; 23: Rush hours only; 28: Every 60 min weekdays, 9am to 3pm; 32: Every 60 min weekdays, 9am to 3pm; 38: Every 30 min weekdays, 9am to 3pm; 43: Every 15 min weekdays, 9am to 3pm; 44: Every 60 min weekdays, 9am to 3pm; 48: Every 30 min weekdays, 9am to 3pm; 52: Every 30 min weekdays, 9am to 3pm; 83D: Every 30 min weekdays, 9am to 3pm; 83L: Every 30 min weekdays, 9am to 3pm; 116X: Rush hours only; 120X: Every 30 min weekdays, 9am to 3pm; ART: Every 30 min weekdays, 9am to 3pm; CV: Rush hours only; EV: Rush hours only; FF: Every 15 min weekdays, 9am to 3pm; FreeRide: Every 3 min weekdays, 9am to 3pm; LD1: A few trips a day; LX2: Rush hours only; MetroRide: A few trips a day; PD: Rush hours only; RX: Rush hours only; the view is a rectangle at zoom 13, not the key’s 2 km circle: a line drawn just outside the radius can be listed here, and one just inside a corner can be missed

Trace (4 steps, 219s):

- s1 open the map — 390x844, light, clock held at 2026-12-15T17:07:00.000Z [shots/R2-s01-open.png]
- s2 search “Union” — chose “Union Station, Rail station, A, B, C, E, G, N, W” [shots/R2-s02-search.png]
- s3 stand downtown and list what is in view over Union Station — in view: A (rail), B (rail), C (rail), E (rail), G (rail), N (rail), W (rail), 0 (bus), 0L (bus), 1 (bus), 3L (bus), 6 (bus), 8 (bus), 9 (bus), 10 (bus), 15 (bus), 15L (bus), 16 (bus), 19 (bus), 20 (bus), 23 (bus), 28 (bus), 32 (bus), 38 (bus), 43 (bus), 44 (bus), 48 (bus), 52 (bus), 83D (bus), 83L (bus), 116X (bus), 120X (bus), ART (bus), CV (bus), EV (bus), FF (bus), FreeRide (bus), LD1 (bus), LX2 (bus), MetroRide (bus), PD (bus), RX (bus) [shots/R2-s03-downtown.png]
- s4 read each in-view line’s weekday midday frequency — 42 lines read; 32 stated a midday headway; 13 are 15 min or better: 0, 0L, 15, 15L, 16, 43, A, C, E, FF, FreeRide, G, W [shots/R2-s04-result.png]
