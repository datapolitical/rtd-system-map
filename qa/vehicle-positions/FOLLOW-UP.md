# Issue-ready follow-up (not filed: this job cannot post to GitHub)

Title: **Live/Go arrow can point at the stop a vehicle has just left**

Body:

> Live and Go draw a vehicle's pointer toward its reported stop whenever that
> stop is more than 25 m away (#524, `public/js/live-state.js`). On the
> recorded real feed (`qa/screen/fixtures/live-feed.json`, 8 RTD vehicles) 4 of
> the 8 arrows differ from RTD's own bearing by more than 10°, three of them by
> about 180°:
>
> | Vehicle | Route | Feed bearing | Arrow | Stop | Stop from vehicle | status |
> |---|---|---|---|---|---|---|
> | 20261214_A_A_1 | A | 0° | 221° | 34667 Union Station Track 1 | 73 m | STOPPED_AT |
> | 3602 | AB1 | 0° | 173° | 12609 Broadway & University Ave | 720 m | IN_TRANSIT_TO |
> | 6329 | 121 | 358° | 174° | 15916 S Peoria St & Amherst Way | 93 m | IN_TRANSIT_TO |
> | 6547 | 45 | 263° | 286° | 33482 Dunkirk St & Robins Dr | 624 m | IN_TRANSIT_TO |
>
> The pointer ink itself matches the page's bearing to within 1.9° and every
> marker is within 0.4 px of the reported position
> (`qa/vehicle-positions/REPORT.md`), so this is only which direction the page
> calls the heading.
>
> The meaning of `IN_TRANSIT_TO` is read two ways. The gtfs-realtime.proto
> comment says the vehicle "has departed and is in transit to the next stop";
> the gtfs.org reference says the referenced stop is the next stop. If it is
> the next stop, the page is right and RTD's bearing is stale. If it is the
> stop just left, the arrow points backwards for every vehicle in transit.
>
> Options: keep #524 as is; only use the stop direction within 90° of the feed
> bearing; use it only when STOPPED_AT/INCOMING_AT; look up `stop_sequence + 1`'s
> stop from the trip's stop list (needs trip data on the page). Capturing a few
> minutes of the live relay with `stop_sequence` (RTD sent null in the
> recording) would settle which reading RTD's feed means before choosing.
>
> Needs Chris's decision: #524 chose the stop over the bearing and
> `qa/screen/pins.json` `p15-524-arrows` asserts it for the A train.

Evidence in this branch: `qa/vehicle-positions/REPORT.md`,
`measurements.json`, `heading-*.png`, and the measuring tool
`qa/vehicle-positions/measure.mjs`.
