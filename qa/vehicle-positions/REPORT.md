# #1138: Live and Go vehicle positions and headings, measured

**Result: every drawn vehicle marker is within 0.4 px of the feed's position
(the issue's bar is 2 px), and every pointer is within 1.9° of the bearing the
page drew (the bar is 10°).** Against the *feed* bearing, however, 4 of the 8
recorded vehicles differ by more than 10°: the page deliberately draws the
direction to the reported stop instead (#524), and for three of them that stop
lies behind the feed bearing. That is a product question, prepared in
"Decision needed" below; no behaviour was changed.

## What was measured, on what

- Feed: `qa/screen/fixtures/live-feed.json`, a recorded Live relay snapshot of
  **8 real RTD vehicles and 49 alerts**, captured 2026-12-14T09:58:59Z. It is
  replayed over the page's own WebSocket exactly as `qa/screen/live.mjs` does
  (`page.routeWebSocket`). Nothing is invented or moved; the vehicles keep
  RTD's reported positions and bearings.
- Build: this worktree, branch `mac/1138-auto-accuracy-live-and-go-dra-12220940`
  from `bd49fc323` (main), served from `public/` on `127.0.0.1:8788` with the
  Range-capable static server `qa/perf/serve-range.mjs` (the Live relay needs a
  generated `trip-inference.json`; the recorded feed needs no relay).
- Browser: Playwright 1.55.1 Chromium, headless, GPU args, **390 x 844 CSS px,
  device pixel ratio 3**, light and dark.
- Modes and zooms: Live at z12, z14, z16; Go at z12, **z12.5**, z14, z16. Go's
  own markers start at `GO_FROM` = 12.5, so Go at z12 draws Live's small marks
  by design; z12.5 is added to read Go's first marker zoom.
- Places: **downtown** (Union Station, 39.7536 / -104.9996) and a **suburb**
  (Boulder, 40.0163 / -105.2777), plus a view centred on each of the 8 vehicles
  at each zoom so the sample is not only whichever vehicles happen to be in the
  two area views.
- 140 views, 150 vehicle readings, 146 with marker ink measured. 9 views that
  had not finished loading tiles were left out (counts per table row in
  `measurements.json`). The five views without ink had their marker merged
  into a neighbour's ink at z12; they are reported as not attributable, not as
  offsets.

## How the numbers were read

`qa/vehicle-positions/measure.mjs` does, per view:

1. **Source offset (the issue's `queryRenderedFeatures` step):** for every
   visible symbol layer whose source is `live-vehicles` or `live-go`, the
   rendered features' geometry is projected with `map.project`, and compared
   with `map.project(feed lon/lat)`. This is what the renderer holds for the
   vehicle, so it measures whether the page ever moves a vehicle's coordinates.
2. **Marker ink offset:** a paint-only pass (`setPass` from
   `qa/screen/inpage.mjs`) leaves Live's marks alone on black; the body blobs
   are found from the lit mask (threshold 24) and the nearest blob centroid is
   compared with the projected feed point. The same pass with pointers only
   gives the pointer blob; its direction from the vehicle point is the drawn
   heading. All in CSS px; bearings clockwise from north.
3. **Settled frames only:** the camera is moved with `jumpTo`, and the capture
   waits for loaded tiles and a 700 ms settle. A first run that captured during
   the z16 handoff read one marker at 12 px; the settled rerun reads 0.2 px for
   the same view, so the wait is what makes the number trustworthy.

## Position offsets (max / p95, CSS px)

| Mode | Zoom | Theme | n | Source offset | Marker ink offset | Pointer vs page bearing (max) |
|---|---|---|---|---|---|---|
| Live | 12 | light | 12 | 0 / 0 | 0.3 / 0.3 | 1.64° |
| Live | 12 | dark | 12 | 0 / 0 | 0.3 / 0.3 | 1.64° |
| Live | 14 | light | 8 | 0 / 0 | 0.3 / 0.3 | 0.95° |
| Live | 14 | dark | 9 | 0 / 0 | 0.3 / 0.3 | 1.19° |
| Live | 16 | light | 9 | 0 / 0 | 0.4 / 0.4 | 0.94° |
| Live | 16 | dark | 9 | 0 / 0 | 0.4 / 0.4 | 0.94° |
| Go | 12 | light | 12 | 0 / 0 | 0.3 / 0.3 | 1.67° |
| Go | 12 | dark | 13 | 0 / 0 | 0.3 / 0.3 | 1.58° |
| Go | 12.5 | light | 10 | 0.1 / 0.1 | 0.3 / 0.3 | 1.90° |
| Go | 12.5 | dark | 10 | 0.1 / 0.1 | 0.3 / 0.3 | 1.90° |
| Go | 14 | light | 9 | 0 / 0 | 0.3 / 0.3 | 1.09° |
| Go | 14 | dark | 9 | 0 / 0 | 0.3 / 0.3 | 1.09° |
| Go | 16 | light | 10 | 0 / 0 | 0.4 / 0.4 | 1.13° |
| Go | 16 | dark | 9 | 0 / 0 | 0.4 / 0.4 | 1.13° |

No offset reaches 2 px; the largest is 0.4 px. Both themes read the same, as
they should: the marker is one image in one place, only its colours change.

## The worst five vehicles (one view each; captures committed here)

| # | Vehicle | Route | View | Ink offset |
|---|---|---|---|---|
| 1 | 3602 | AB1 | Live z16, light, suburb | 0.4 px |
| 2 | 20261214_A_A_1 | A | Live z12, light, downtown | 0.3 px |
| 3 | 3624 | ATA | Live z12, light, centred on 3624 | 0.3 px |
| 4 | 6073 | 45 | Live z12, light, centred on 6073 | 0.3 px |
| 5 | 6547 | 45 | Live z12, light, centred on 6547 | 0.3 px |

Captures: `worst-1-live-z16-light-3602-0.4px.png` and the four
`worst-{2..5}-...png` beside it. The magenta corner ticks mark the feed's point;
the marker sits on it in every one.

## Headings

The pointer itself is accurate: its ink direction is within **1.9°** of the
bearing the page drew, in every view (table above). The page's bearing is not
always the feed's: `public/js/live-state.js` (lines 107-118) prefers the
direction to the reported stop when that stop is more than 25 m away (#524),
and falls back to RTD's bearing otherwise.

Against the feed bearing, 4 of the 8 vehicles differ by more than 10°:

| Vehicle | Route | Feed bearing | Arrow | Stop reported | Stop from vehicle | Bearing to stop | current_status |
|---|---|---|---|---|---|---|---|
| 20261214_A_A_1 | A | 0° | 221° | 34667 Union Station Track 1 | 73 m | 221° | 1 STOPPED_AT |
| 3602 | AB1 | 0° | 173° | 12609 Broadway & University Ave | 720 m | 173° | 2 IN_TRANSIT_TO |
| 6329 | 121 | 358° | 174° | 15916 S Peoria St & Amherst Way | 93 m | 174° | 2 IN_TRANSIT_TO |
| 6547 | 45 | 263° | 286° | 33482 Dunkirk St & Robins Dr | 624 m | 286° | 2 IN_TRANSIT_TO |

The other four are within 5°. Captures: `heading-AB1-3602-feed0-arrow173.png`,
`heading-121-6329-feed358-arrow174.png`,
`heading-A-20261214_A_A_1-feed0-arrow221.png`,
`heading-45-6547-feed263-arrow286.png` (the arrow is visible below each pill).

## Decision needed (not made here)

Whether the arrow should follow the reported stop or the feed bearing is
Chris's call: #524 chose the stop, and `qa/screen/pins.json`'s
`p15-524-arrows` pin asserts it for the A train. The cases above split two ways:

- If the reported stop is the **next** stop (the current gtfs.org reference
  reads `IN_TRANSIT_TO` that way: "the referenced stop is the next stop"), the
  page is right and RTD's bearing is stale; the A train is STOPPED_AT, so its
  stop is the platform it is at.
- If it is the stop just left (the gtfs-realtime.proto comment says
  `IN_TRANSIT_TO` means "has departed and is in transit to the next stop"),
  then 3602, 6329 and 6547 point backwards, and the fix is to use the feed
  bearing, or `stop_sequence + 1`'s stop, while in transit.

Options and what they would change on these 8: keep as is (4 over 10°);
only use the stop within 90° of the feed bearing (A 221°->0°, 3602 173°->0°,
6329 174°->358°; the #591 pin changes); use the stop only when STOPPED_AT or
INCOMING_AT (3602, 6329, 6547 fall back; A stays 221°); look up the following
stop by `stop_sequence` (needs the trip's stop list on the page; fixes all
three if the stop is behind). One more real-feed capture with `stop_sequence`
(RTD sent null in this recording) would settle which reading RTD's feed means.

The issue-ready text is `qa/vehicle-positions/FOLLOW-UP.md`. Because this job
cannot open GitHub issues, that is what is unmet from the issue's Done when:
a heading over 10° has neither a fix nor its own issue yet.

## What was not measured

- One recorded snapshot, 8 vehicles: enough to judge each marker, not the
  distribution of a 400-vehicle feed. p95 over 8-13 readings is close to max
  by construction; the table says n so it is read that way.
- Go at z12 is Live's marks (Go's marker starts at 12.5); z12.5 is reported too.
- Headless Chromium on this Mac; a phone's WebKit was not run.
- The capture is of a days-old recording, so Go draws it at its stale opacity
  (0.45). That dims edges but does not move a centroid.
- Alert marks and names were not judged here; #591's pixel suite owns those.

## Reproduce

```sh
node qa/perf/serve-range.mjs public 8788   # or npm run dev on PORT
node qa/vehicle-positions/measure.mjs --url http://127.0.0.1:8788
```

The full per-view record (every camera, vehicle, blob and bearing) is
`measurements.json`; the summary tables above are its `summary` and `worst`.
