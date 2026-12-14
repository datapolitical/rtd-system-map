# #591: Live and Go judged on pixels

The screen suite runs with Live off, so no check ever sees a vehicle or an alert. These
pictures are from `qa/screen/live.mjs`, which opens the same page with Live (or Go) on
against REAL data (the local relay, whose feed is RTD's own), then judges the screen:

- `plants/` - the clean view at z14 on Union Station (dark), then one planted fault at a time
  (a vehicle moved 30 px, a vehicle hidden, a route alert moved 30 px), each with the
  `rider.png` the rider sees and the pass picture it was judged from (`*-body.png`: vehicle
  bodies alone on black; `*-alert.png`: alert badges alone). The clean view raised nothing;
  the planted vehicle's mark was 0.3 px from its reported position before the plant and
  29.8 px after the move (183.6 px after the hide, i.e. no mark at all near it); the alert's
  badge was 0.2 px from its place before and 29.8 px after. `L.png`/`Z.png` are the clean
  passes.
- `z12/` - Live at z12 over downtown (dark): station names buried under vehicle capsules.
  This is the `live-dominates` finding the suite never had: a name whose letters are covered
  past the `lost` threshold. The picture is the evidence; the count changes with the feed.
- `pin524/` - the 524 pin's camera (z16, 16th Street, dark) at night: no vehicle is in view,
  so the pin's arrow check has nothing to judge (reported as unjudged, not as fixed).

Everything here is at 402x654 css px, dpr 3, Chromium with the real GPU. The run's JSON
(`summary.json`, `record.json` per view) stays in `qa/.scratch/screen/live` (ignored by git).
