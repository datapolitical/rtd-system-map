# Rider journeys run (2026-12-14T17-29-00-718Z)

- Seed: 333; theme: light; viewport: 390x844 Chromium
- Simulated rider time (GTFS tasks): 2026-12-15T17:07:00.000Z; C2 graded at its driving instant
- Base: http://127.0.0.1:8790; map built: 2026-12-12T20:18:04.038Z
- GTFS feed: Sep26-37484-25-26-20261211-135420 (f10f761ad8f7…)
- Results: C1=right, C2=right, C4=right, V1=right, V2=right, R3=right, P2=right, P4=right, R4=right, V3=wrong, V4=right

Verdicts are sorted confident-wrong first (#66). Each task shows the map's transcribed answer against the answer key.

## V3 — wrong (severity: false information) · Visitor arriving at a hub or the airport

Prompt: Which buses also stop at (or within about 250 m of) Union Station? List every bus route.

Finish line: List the bus routes serving stops within 250 m of the station.

Map's answer: ["0","9","15","15L","19","23","83L","120X","FF","FreeRide","LD1","LX2","MetroRide"]

Answer key expected: {"routes":["0","9","15","15L","19","23","83L","120X","FF1","FF2","FreeRide","LD1","LX2","MetroRide"]}

Grader detail: {"verdict":"wrong","taskId":"V3","kind":"route-list","severity":"false information","missing":["ff1","ff2"],"extra":["ff"],"expected":{"routes":["0","9","15","15L","19","23","83L","120X","FF1","FF2","FreeRide","LD1","LX2","MetroRide"]},"got":["0","9","15","15L","19","23","83L","120X","FF","FreeRide","LD1","LX2","MetroRide"]}

Notes: buses are the expanded station card's bus chips; the key counts stops within 250 m, so a bus only at a nearby separate stop is a genuine map/key gap, recorded rather than smoothed over; page errors: Failed to fetch | Failed to fetch | Failed to fetch

Trace (4 steps, 11s):

- s1 open the map — 390x844, light, clock held at 2026-12-15T17:07:00.000Z [shots/V3-s01-open.png]
- s2 search “Union Station” — chose “Union Station, Rail station, A, B, C, E, G, N, W” [shots/V3-s02-search.png]
- s3 expand “All departures and lines” — chips before expand: W (rail), B (rail), E (rail) [shots/V3-s03-expanded.png]
- s4 read the bus lines on the station card — bus chips: 0, 9, 15, 15L, 19, 23, 83L, 120X, FF, FreeRide, LD1, LX2, MetroRide; all chips: W (rail), B (rail), E (rail), A (rail), G (rail), C (rail), N (rail), A (rail), B (rail), C (rail), E (rail), G (rail), N (rail), W (rail), 0 (bus), 9 (bus), 15 (bus), 15L (bus), 19 (bus), 23 (bus), 83L (bus), 120X (bus), FF (bus), FreeRide (bus), LD1 (bus), LX2 (bus), MetroRide (bus) [shots/V3-s04-card.png]

## C1 — right · Daily commuter

Prompt: At Sheridan Blvd & W 35th Ave (stop 16468), read the next departure — which route, and at what time?

Finish line: Name the next departure's time for its route and direction.

Map's answer: "10:25"

Answer key expected: {"tripId":"116066243","routeId":"51","routeName":"51","direction":"0","headsign":"US36 & Sheridan","seconds":37557,"clock":"10:25","serviceDate":"20261215"}

Grader detail: {"verdict":"right","taskId":"C1","kind":"next-departure","severity":null,"diffSeconds":57,"expected":{"tripId":"116066243","routeId":"51","routeName":"51","direction":"0","headsign":"US36 & Sheridan","seconds":37557,"clock":"10:25","serviceDate":"20261215"},"got":"10:25"}

Notes: page errors: Failed to fetch | Failed to fetch | Failed to fetch

Trace (3 steps, 10s):

- s1 open the map — 390x844, light, clock held at 2026-12-15T17:07:00.000Z [shots/C1-s01-open.png]
- s2 search “16468” — chose “Sheridan Blvd & W 35th Ave, Stop 16468, Northbound” [shots/C1-s02-search.png]
- s3 read the stop card — card rows: 51 to US36 & Sheridan 10:25am, 10:55am [shots/C1-s03-card.png]

## C2 — right · Daily commuter

Prompt: Is anything wrong on route 37 right now? Name the alert, or say there is none.

Finish line: Name the active alert for the route, or correctly say none is active.

Map's answer: []

Answer key expected: {"alerts":[]}

Grader detail: {"verdict":"right","taskId":"C2","kind":"alerts","severity":null,"claimed":0,"expected":{"alerts":[]},"got":[]}

Notes: no alert mark drawn for route 37; page errors: Failed to fetch | Failed to fetch | Failed to fetch

Trace (4 steps, 10s):

- s1 open the map — 390x844, light, real clock [shots/C2-s01-open.png]
- s2 turn Live on — alerts ride on Live marks; a rider checks the line there [shots/C2-s02-live-on.png]
- s3 search “37” — chose “Route 37, Smith Road Industrial, Every 60 min” [shots/C2-s03-search.png]
- s4 look for an alert mark on the line — no route alert mark for 37 (route marks drawn: 153, 8, 104L, ART, 72, 9, 12, 35, 204, 4) [shots/C2-s04-no-mark.png]

## C4 — right · Daily commuter

Prompt: On route 0L: is it running more or less often in the next 90 minutes than at midday? Say the current frequency tier (none / 15-min-or-better / 30-min-or-better / hourly / infrequent) and the midday one.

Finish line: Say the line's current (next-90-minutes) tier versus its midday tier.

Map's answer: {"tier":"15-min-or-better","middayTier":"15-min-or-better"}

Answer key expected: {"tier":"15-min-or-better","headwayMinutes":15,"middayTier":"15-min-or-better","middayHeadwayMinutes":15}

Grader detail: {"verdict":"right","taskId":"C4","kind":"composite","severity":null,"parts":[{"from":"tier","kind":"headway-tier","verdict":"right","detail":null},{"from":"middayTier","kind":"headway-tier","verdict":"right","detail":null}],"expected":{"tier":"15-min-or-better","headwayMinutes":15,"middayTier":"15-min-or-better","middayHeadwayMinutes":15},"got":{"tier":"15-min-or-better","middayTier":"15-min-or-better"}}

Notes: card said now: “Every 15 min now”, midday: “Every 15 min”; page errors: Failed to fetch | Failed to fetch | Failed to fetch

Trace (6 steps, 14s):

- s1 open the map — 390x844, light, clock held at 2026-12-15T17:07:00.000Z [shots/C4-s01-open.png]
- s2 search “0L” — chose “Route 0L, South Broadway Limited, Every 15 min” [shots/C4-s02-search.png]
- s3 read the route card (Network) — line: Civic Center – I-25 / Broadway·Every 15 min [shots/C4-s03-network.png]
- s4 open “Times through the week” — headline: Every 15 min weekdays, 9am to 3pm [shots/C4-s04-panel.png]
- s5 turn Live on
- s6 read the route card (Live) — line: Civic Center – I-25 / Broadway·Every 15 min now [shots/C4-s06-live.png]

## P2 — right · Occasional trip planner

Prompt: Can I get from 40th  / Airport - Gateway Park Station to Denver Airport Station by train, and where do I board?

Finish line: Say whether a direct train exists, its line, and the boarding station.

Map's answer: {"line":"A"}

Answer key expected: {"direct":true,"line":"A","boardingStation":"33740","boardingStationName":"40th  / Airport - Gateway Park Station"}

Grader detail: {"verdict":"right","taskId":"P2","kind":"rail-path","severity":null,"gotLine":"A","expectedLine":"A","expected":{"direct":true,"line":"A","boardingStation":"33740","boardingStationName":"40th  / Airport - Gateway Park Station"},"got":{"line":"A"}}

Notes: page errors: Failed to fetch | Failed to fetch | Failed to fetch

Trace (4 steps, 11s):

- s1 open the map — 390x844, light, clock held at 2026-12-15T17:07:00.000Z [shots/P2-s01-open.png]
- s2 search “40th  / Airport - Gateway Park” — chose “40th / Airport - Gateway Park, Rail station, A” [shots/P2-s02-search.png]
- s3 expand the station card — rows before expand: A to Denver Airport; A to Union Station [shots/P2-s03-expanded.png]
- s4 read the origin station card — rows: A to Denver Airport; A to Union Station [shots/P2-s04-card.png]

## P4 — right · Occasional trip planner

Prompt: Where does route ART go (its ends), and how often does it run on Sunday at midday?

Finish line: Name the route's ends and its Sunday midday headway in minutes.

Map's answer: {"ends":["Alameda","40th / Colorado"],"sundayHeadwayMinutes":60}

Answer key expected: {"ends":["40th & Colorado Station","40th & Colorado Station Gate C","Alameda Station","Alameda Station Gate E"],"terminals":[{"id":"33704","name":"Alameda Station","names":["Alameda Station","Alameda Station Gate E"]},{"id":"34500","name":"40th / Colorado Station","names":["40th / Colorado Station","40th & Colorado Station","40th & Colorado Station Gate C"]}],"sundayHeadwayMinutes":60,"sundayDate":"20261220"}

Grader detail: {"verdict":"right","taskId":"P4","kind":"composite","severity":null,"parts":[{"from":"ends","kind":"line-ends","verdict":"right","detail":null},{"from":"sundayHeadwayMinutes","kind":"headway-minutes","verdict":"right","detail":null}],"expected":{"ends":["40th & Colorado Station","40th & Colorado Station Gate C","Alameda Station","Alameda Station Gate E"],"terminals":[{"id":"33704","name":"Alameda Station","names":["Alameda Station","Alameda Station Gate E"]},{"id":"34500","name":"40th / Colorado Station","names":["40th / Colorado Station","40th & Colorado Station","40th & Colorado Station Gate C"]}],"sundayHeadwayMinutes":60,"sundayDate":"20261220"},"got":{"ends":["Alameda","40th / Colorado"],"sundayHeadwayMinutes":60}}

Notes: card ends: Alameda – 40th / Colorado; Sunday row read: “Every 60 min”; page errors: Failed to fetch | Failed to fetch | Failed to fetch

Trace (4 steps, 10s):

- s1 open the map — 390x844, light, clock held at 2026-12-15T17:07:00.000Z [shots/P4-s01-open.png]
- s2 search “ART” — chose “Route ART, Art District Connector, Every 30 min” [shots/P4-s02-search.png]
- s3 read the route card ends — line: Alameda – 40th / Colorado·Every 30 min [shots/P4-s03-network.png]
- s4 open “Times through the week” — rows: Weekdays, 6 to 9am: Every 30 min; Weekdays, 3 to 6pm: Every 30 min; Weekdays, 7 to 10pm: Every 30 min; Saturday, 9am to 3pm: Every 60 min; Sunday, 9am to 3pm: Every 60 min [shots/P4-s04-panel.png]

## R3 — right · Service researcher / advocate

Prompt: Share this view (centred on Union Station) so someone else sees the same map. Produce a link.

Finish line: Produce a shareable link; reopening it reproduces camera, time and theme.

Map's answer: {"centre":[-105.002733,39.755067],"zoom":14}

Answer key expected: {"view":{"centre":[-105.002733,39.755067],"zoom":14}}

Grader detail: {"verdict":"right","taskId":"R3","kind":"url-roundtrip","severity":null,"centreMetres":0,"zoomDiff":0,"expected":{"view":{"centre":[-105.002733,39.755067],"zoom":14}},"got":{"centre":[-105.002733,39.755067],"zoom":14}}

Notes: first opening hash: #14/39.755067/-105.002733; second opening hash: #14/39.755067/-105.002733; hashes agree: true; page errors: Failed to fetch | Failed to fetch | Failed to fetch

Trace (3 steps, 12s):

- s1 open the map — 390x844, light, clock held at 2026-12-15T17:07:00.000Z [shots/R3-s01-open.png]
- s2 open the shared link — link http://127.0.0.1:8790/#14/39.755067/-105.002733 -> hash #14/39.755067/-105.002733, camera zoom 14.00 centre -105.00273,39.75507 [shots/R3-s02-shared.png]
- s3 reopen the shared link (round-trip) — link http://127.0.0.1:8790/#14/39.755067/-105.002733 -> hash #14/39.755067/-105.002733, camera zoom 14.00 centre -105.00273,39.75507 [shots/R3-s03-reopened.png]

## R4 — right · Service researcher / advocate

Prompt: Is W 38th Ave & Pierce St currently served (trains or buses calling this week), or is it unserved?

Finish line: Say served or not, checked against the next 7 days of GTFS service.

Map's answer: {"served":true}

Answer key expected: {"served":true,"firstDate":"20261215"}

Grader detail: {"verdict":"right","taskId":"R4","kind":"station-served","severity":null,"gotBool":true,"expectedBool":true,"expected":{"served":true,"firstDate":"20261215"},"got":{"served":true}}

Notes: search result said: “W 38th Ave & Pierce St, Stop 11038, Eastbound”; page errors: Failed to fetch | Failed to fetch | Failed to fetch

Trace (3 steps, 9s):

- s1 open the map — 390x844, light, clock held at 2026-12-15T17:07:00.000Z [shots/R4-s01-open.png]
- s2 search “W 38th Ave & Pierce St” — chose “W 38th Ave & Pierce St, Stop 11038, Eastbound” [shots/R4-s02-search.png]
- s3 read whether the station is served — search label: “W 38th Ave & Pierce St, Stop 11038, Eastbound”; rows: 1, chips: 1; departures: NEXT DEPARTURES, SCHEDULED Route 38 to Central Park Station 10:24am, 10:54am Wheelchair accessible [shots/R4-s03-card.png]

## V1 — right · Visitor arriving at a hub or the airport

Prompt: You just landed at the airport. Can you get to Union Station by train, on which line, and where do you board?

Finish line: Name the airport line and its boarding station.

Map's answer: {"line":"A"}

Answer key expected: {"direct":true,"line":"A","boardingStation":"34503","boardingStationName":"Denver Airport Station","destinationStation":"33727"}

Grader detail: {"verdict":"right","taskId":"V1","kind":"rail-path","severity":null,"gotLine":"A","expectedLine":"A","expected":{"direct":true,"line":"A","boardingStation":"34503","boardingStationName":"Denver Airport Station","destinationStation":"33727"},"got":{"line":"A"}}

Notes: page errors: Failed to fetch | Failed to fetch | Failed to fetch

Trace (3 steps, 9s):

- s1 open the map — 390x844, light, clock held at 2026-12-15T17:07:00.000Z [shots/V1-s01-open.png]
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

- s1 open the map — 390x844, light, clock held at 2026-12-15T17:07:00.000Z [shots/V2-s01-open.png]
- s2 search “Union Station” — chose “Union Station, Rail station, A, B, C, E, G, N, W” [shots/V2-s02-search.png]
- s3 read the station card collapsed — rows shown: W to Jeffco; B to Westminster Station; E to RidgeGate [shots/V2-s03-card.png]
- s4 expand “All departures and lines” — rows: W to Jeffco; B to Westminster Station; E to RidgeGate; A to Denver Airport; G to Wheat Ridge Ward Station; C to Mineral; N to 124th – Eastlake [shots/V2-s04-expanded.png]

## V4 — right · Visitor arriving at a hub or the airport

Prompt: What is the nearest Park-n-Ride to Union Station, and how many spaces does it have?

Finish line: Name the nearest facility and its parking spaces.

Map's answer: {"name":"41st / Fox","spaces":500}

Answer key expected: {"name":"41st / Fox Station","spaces":500,"metres":2158}

Grader detail: {"verdict":"right","taskId":"V4","kind":"facilities","severity":null,"gotName":"41st / Fox","expectedName":"41st / Fox Station","expected":{"name":"41st / Fox Station","spaces":500,"metres":2158},"got":{"name":"41st / Fox","spaces":500}}

Notes: search result read: “41st / Fox, Rail station, B, G”; opened card titled “41st / Fox”; page errors: Failed to fetch | Failed to fetch | Failed to fetch

Trace (3 steps, 10s):

- s1 open the map — 390x844, light, clock held at 2026-12-15T17:07:00.000Z [shots/V4-s01-open.png]
- s2 search “41st / Fox Station” (nearest Park-n-Ride) — chose “41st / Fox, Rail station, B, G” [shots/V4-s02-search.png]
- s3 read the facility card — card title: “41st / Fox”; card text: 41st / Fox | Rail station·500 parking spaces | NEXT DEPARTURES, SCHEDULED | G | Line | to | Union Station | 10:11am, 10:26am | B | Line | to | Westminster Station | 10:13am, 11:13am | G | Line | to | Wheat Ridge Ward Station | 10:20am, 10:3 [shots/V4-s03-card.png]
