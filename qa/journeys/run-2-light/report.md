# Rider journeys run (2026-12-14T11-23-28-768Z)

- Seed: 333; theme: light; viewport: 390x844 Chromium
- Simulated rider time (GTFS tasks): 2026-12-14T17:07:00.000Z; C2 graded at its driving instant
- Base: http://127.0.0.1:8794; map built: 2026-12-12T20:18:04.038Z
- GTFS feed: Sep26-37484-25-26-20261211-135420 (f10f761ad8f7…)
- Results: C1=right, C2=not-gradable, C4=right, V1=right, V2=right

Verdicts are sorted confident-wrong first (#66). Each task shows the map's transcribed answer against the answer key.

## C2 — not-gradable · Daily commuter

Prompt: Is anything wrong on route 37 right now? Name the alert, or say there is none.

Finish line: Name the active alert for the route, or correctly say none is active.

Reason: not-gradable: the Live relay never delivered a snapshot in 90 s, so alert marks cannot be observed in this environment (start npm run dev beside npm run dev:live).

Map's answer: null

Answer key expected: {"alerts":[]}

Trace (2 steps, 94s):

- s1 open the map — 390x844, light, real clock [shots/C2-s01-open.png]
- s2 turn Live on — alerts ride on Live marks; a rider checks the line there [shots/C2-s02-live-on.png]

## C1 — right · Daily commuter

Prompt: At Sheridan Blvd & W 35th Ave (stop 16468), read the next departure — which route, and at what time?

Finish line: Name the next departure's time for its route and direction.

Map's answer: "10:25"

Answer key expected: {"tripId":"116066243","routeId":"51","routeName":"51","direction":"0","headsign":"US36 & Sheridan","seconds":37557,"clock":"10:25","serviceDate":"20261214"}

Grader detail: {"verdict":"right","taskId":"C1","kind":"next-departure","severity":null,"diffSeconds":57,"expected":{"tripId":"116066243","routeId":"51","routeName":"51","direction":"0","headsign":"US36 & Sheridan","seconds":37557,"clock":"10:25","serviceDate":"20261214"},"got":"10:25"}

Notes: page errors: Failed to fetch | Failed to fetch | Failed to fetch

Trace (3 steps, 9s):

- s1 open the map — 390x844, light, clock held at 2026-12-14T17:07:00.000Z [shots/C1-s01-open.png]
- s2 search “16468” — chose “Sheridan Blvd & W 35th Ave, Stop 16468, Northbound” [shots/C1-s02-search.png]
- s3 read the stop card — card rows: 51 to US36 & Sheridan 10:25am, 10:55am [shots/C1-s03-card.png]

## C4 — right · Daily commuter

Prompt: On route 0L: is it running more or less often in the next 90 minutes than at midday? Say the current frequency tier (none / 15-min-or-better / 30-min-or-better / hourly / infrequent) and the midday one.

Finish line: Say the line's current (next-90-minutes) tier versus its midday tier.

Map's answer: {"tier":"15-min-or-better","middayTier":"15-min-or-better"}

Answer key expected: {"tier":"15-min-or-better","headwayMinutes":15,"middayTier":"15-min-or-better","middayHeadwayMinutes":15}

Grader detail: {"verdict":"right","taskId":"C4","kind":"composite","severity":null,"parts":[{"from":"tier","kind":"headway-tier","verdict":"right","detail":null},{"from":"middayTier","kind":"headway-tier","verdict":"right","detail":null}],"expected":{"tier":"15-min-or-better","headwayMinutes":15,"middayTier":"15-min-or-better","middayHeadwayMinutes":15},"got":{"tier":"15-min-or-better","middayTier":"15-min-or-better"}}

Notes: card said now: “Every 15 min now”, midday: “Every 15 min”; page errors: Failed to fetch | Failed to fetch | Failed to fetch

Trace (6 steps, 11s):

- s1 open the map — 390x844, light, clock held at 2026-12-14T17:07:00.000Z [shots/C4-s01-open.png]
- s2 search “0L” — chose “Route 0L, South Broadway Limited, Every 15 min” [shots/C4-s02-search.png]
- s3 read the route card (Network) — line: Civic Center – I-25 / Broadway·Every 15 min [shots/C4-s03-network.png]
- s4 open “Times through the week” — headline: Every 15 min weekdays, 9am to 3pm [shots/C4-s04-panel.png]
- s5 turn Live on
- s6 read the route card (Live) — line: Civic Center – I-25 / Broadway·Every 15 min now [shots/C4-s06-live.png]

## V1 — right · Visitor arriving at a hub or the airport

Prompt: You just landed at the airport. Can you get to Union Station by train, on which line, and where do you board?

Finish line: Name the airport line and its boarding station.

Map's answer: {"line":"A"}

Answer key expected: {"direct":true,"line":"A","boardingStation":"34503","boardingStationName":"Denver Airport Station","destinationStation":"33727"}

Grader detail: {"verdict":"right","taskId":"V1","kind":"rail-path","severity":null,"gotLine":"A","expectedLine":"A","expected":{"direct":true,"line":"A","boardingStation":"34503","boardingStationName":"Denver Airport Station","destinationStation":"33727"},"got":{"line":"A"}}

Notes: page errors: Failed to fetch | Failed to fetch | Failed to fetch

Trace (3 steps, 7s):

- s1 open the map — 390x844, light, clock held at 2026-12-14T17:07:00.000Z [shots/V1-s01-open.png]
- s2 search “Denver Airport” — chose “Denver Airport, Rail station, A” [shots/V1-s02-search.png]
- s3 read the airport station card — lines to Union Station: A to Union Station [shots/V1-s03-card.png]

## V2 — right · Visitor arriving at a hub or the airport

Prompt: Which rail lines leave Union Station, and where does each go? List every line and its ends.

Finish line: List every rail line serving the station, with each line's ends.

Map's answer: {"lines":["W","B","E","A","G","C","N"],"ends":["Jeffco","Westminster Station","RidgeGate","Denver Airport","Wheat Ridge Ward Station","Mineral","124th – Eastlake"]}

Answer key expected: {"lines":["A","B","C","E","G","N","W"],"ends":["124th - Eastlake","C-Line to Mineral","C-Line Union Station","Denver Airport","Denver Airport Station","E-Line RidgeGate","E-Line Union Station","Eastlake - 124th Station Track 2","Jeffco Government Center Station","Littleton / Mineral Ave Station","Ridgegate Parkway Station","Union Station","Union Station Track 1","Union Station Track 2","Union Station Track 7","Union Station Track 8","Union Station Track 11","W-Line Federal Ctr","W-Line Jeffco","W-Line Union Station","Westminster Station","Westminster Station N-Bound","Wheat Ridge - Ward Station Track 1","Wheat Ridge Ward Station"],"terminals":[{"id":"33716","name":"Littleton / Mineral Station","names":["C-Line to Mineral","Littleton / Mineral Ave Station","Littleton / Mineral Station"]},{"id":"34241","name":"Jefferson CO Government-Golden Station","names":["Jeffco Government Center Station","Jefferson CO Government-Golden Station","W-Line Jeffco"]},{"id":"34503","name":"Denver Airport Station","names":["Denver Airport","Denver Airport Station"]},{"id":"34504","name":"Wheat Ridge / Ward Road Station","names":["Wheat Ridge - Ward Station Track 1","Wheat Ridge / Ward Road Station","Wheat Ridge Ward Station"]},{"id":"34549","name":"Westminster Station","names":["Westminster Station","Westminster Station N-Bound"]},{"id":"35245","name":"Ridgegate Parkway Station","names":["E-Line RidgeGate","Ridgegate Parkway Station"]},{"id":"35367","name":"Eastlake /124th Ave","names":["124th - Eastlake","Eastlake - 124th Station Track 2","Eastlake /124th Ave"]}],"perLine":[{"line":"A","ends":["Denver Airport Station","Denver Airport","Union Station Track 1","Union Station"]},{"line":"B","ends":["Union Station Track 8","Union Station","Westminster Station N-Bound","Westminster Station"]},{"line":"C","ends":["Union Station Track 11","C-Line Union Station","Littleton / Mineral Ave Station","C-Line to Mineral"]},{"line":"E","ends":["Union Station Track 11","E-Line Union Station","Ridgegate Parkway Station","E-Line RidgeGate"]},{"line":"G","ends":["Union Station Track 7","Union Station","Wheat Ridge - Ward Station Track 1","Wheat Ridge Ward Station"]},{"line":"N","ends":["Eastlake - 124th Station Track 2","124th - Eastlake","Union Station Track 2","Union Station"]},{"line":"W","ends":["Union Station Track 11","W-Line Union Station","Jeffco Government Center Station","W-Line Jeffco","W-Line Federal Ctr"]}]}

Grader detail: {"verdict":"right","taskId":"V2","kind":"composite","severity":null,"parts":[{"from":"lines","kind":"route-list","verdict":"right","detail":null},{"from":"ends","kind":"line-ends","verdict":"right","detail":null}],"expected":{"lines":["A","B","C","E","G","N","W"],"ends":["124th - Eastlake","C-Line to Mineral","C-Line Union Station","Denver Airport","Denver Airport Station","E-Line RidgeGate","E-Line Union Station","Eastlake - 124th Station Track 2","Jeffco Government Center Station","Littleton / Mineral Ave Station","Ridgegate Parkway Station","Union Station","Union Station Track 1","Union Station Track 2","Union Station Track 7","Union Station Track 8","Union Station Track 11","W-Line Federal Ctr","W-Line Jeffco","W-Line Union Station","Westminster Station","Westminster Station N-Bound","Wheat Ridge - Ward Station Track 1","Wheat Ridge Ward Station"],"terminals":[{"id":"33716","name":"Littleton / Mineral Station","names":["C-Line to Mineral","Littleton / Mineral Ave Station","Littleton / Mineral Station"]},{"id":"34241","name":"Jefferson CO Government-Golden Station","names":["Jeffco Government Center Station","Jefferson CO Government-Golden Station","W-Line Jeffco"]},{"id":"34503","name":"Denver Airport Station","names":["Denver Airport","Denver Airport Station"]},{"id":"34504","name":"Wheat Ridge / Ward Road Station","names":["Wheat Ridge - Ward Station Track 1","Wheat Ridge / Ward Road Station","Wheat Ridge Ward Station"]},{"id":"34549","name":"Westminster Station","names":["Westminster Station","Westminster Station N-Bound"]},{"id":"35245","name":"Ridgegate Parkway Station","names":["E-Line RidgeGate","Ridgegate Parkway Station"]},{"id":"35367","name":"Eastlake /124th Ave","names":["124th - Eastlake","Eastlake - 124th Station Track 2","Eastlake /124th Ave"]}],"perLine":[{"line":"A","ends":["Denver Airport Station","Denver Airport","Union Station Track 1","Union Station"]},{"line":"B","ends":["Union Station Track 8","Union Station","Westminster Station N-Bound","Westminster Station"]},{"line":"C","ends":["Union Station Track 11","C-Line Union Station","Littleton / Mineral Ave Station","C-Line to Mineral"]},{"line":"E","ends":["Union Station Track 11","E-Line Union Station","Ridgegate Parkway Station","E-Line RidgeGate"]},{"line":"G","ends":["Union Station Track 7","Union Station","Wheat Ridge - Ward Station Track 1","Wheat Ridge Ward Station"]},{"line":"N","ends":["Eastlake - 124th Station Track 2","124th - Eastlake","Union Station Track 2","Union Station"]},{"line":"W","ends":["Union Station Track 11","W-Line Union Station","Jeffco Government Center Station","W-Line Jeffco","W-Line Federal Ctr"]}]},"got":{"lines":["W","B","E","A","G","C","N"],"ends":["Jeffco","Westminster Station","RidgeGate","Denver Airport","Wheat Ridge Ward Station","Mineral","124th – Eastlake"]}}

Notes: ends are the outbound headsigns as the station card shows them; page errors: Failed to fetch | Failed to fetch | Failed to fetch

Trace (4 steps, 11s):

- s1 open the map — 390x844, light, clock held at 2026-12-14T17:07:00.000Z [shots/V2-s01-open.png]
- s2 search “Union Station” — chose “Union Station, Rail station, A, B, C, E, G, N, W” [shots/V2-s02-search.png]
- s3 read the station card collapsed — rows shown: W to Jeffco; B to Westminster Station; E to RidgeGate [shots/V2-s03-card.png]
- s4 expand “All departures and lines” — rows: W to Jeffco; B to Westminster Station; E to RidgeGate; A to Denver Airport; G to Wheat Ridge Ward Station; C to Mineral; N to 124th – Eastlake [shots/V2-s04-expanded.png]
