# #161 recheck C — the last parked fault: #82 readable bus geometry

Date: 2026-12-14. Map code: `e5ffb6bb410011cebb10d6b8d8bab42165ed90f3`
(`main`, 2026-12-14); evidence commit: `b916cef`. Build data:
`2026-12-12T20:18:04.038Z` (GTFS `Sep26-37484-25-26-20261211-135420`).
Branch: `jobs/892`. No map code changed; this directory is the only addition.

Issue #82 was the one reason still in the “Parked: recheck on the zoomable
map” set without a current-map verdict after rechecks A (#6, #7, #34, #100)
and B (#114, #115, #80). Its own body says the fault was in the classic
drawing's readable geometry (ramp circles, terminal loops, part-time
excursions, widths near stations, halls and terminals); the newest comments
name the leftovers that were still open when it was parked. This recheck
checks those leftovers on the current map, in pixels.

## What was checked

- Current map: `/` (the sheets map). The smooth-zoom trial is retired; there
  is no separate `/zoom/` drawing (`docs/development.md`).
- Viewport: 390 × 844 CSS px, device scale factor 2, touch/mobile, Chromium
  with software GL, light and dark (`?theme=light|dark`), service workers
  blocked for the captures.
- 22 places × 2 themes = 44 PNGs; `manifest.json` records each requested hash
  and the actual centre/zoom. `#17` clamps to the map maximum 16.6.
- Real build data. `npm run dev` recut the copied tiles from the data on disk
  first (the known stale-band case); `public/tiles/` is gitignored and nothing
  tracked changed. Because the copied `public/index.html` stamped archive names
  from before that recut, `node scripts/poster-build.mjs` re-recorded the
  opening view from this build for the captures; its generated page/icons/og
  files were reverted afterwards, so only `qa/` changed.
- `wrangler pages dev` answers PMTiles archive reads with `200` and no
  `Content-Range`, so the default archive path cannot load there (the earlier
  attempt showed `Failed to fetch`). The final captures came from a small
  range-capable static server over `public/`
  (`range-server.mjs`, port 8790), which serves the same files the
  live site serves. That is a local-server limit, not a map fault.
- Read personally at original resolution: 19 captures plus the JUMP crop (JUMP
  loop light/dark, Civic Center hall light/dark, Union hall z16 light/dark and
  z17 light, Federal & Colfax z14 dark and z16 light, Colfax/I-25 z16 light,
  Federal/I-70 z16 light, Arvada Ridge z12, route 24 z12, the two road jogs,
  Downtown Boulder z16 light/dark, Eastlake z14, Union 120X z12). All verdicts
  below rest on those pixels; the unread halves are committed and use the same
  geometry sources.

Before evidence: the issue's own parked-fault text and comments (including
the named leftover places) are the “before”. The previous recheck at commit
`23c0910` (2026-12-10, current-map captures) is copied to
[before-dec10/](before-dec10/) for the two halls it framed (Union z14,
Civic Center/downtown z14); it did not capture #82's other places.

## Verdict: FIXED

The parked classic faults do not show on the current map. Per place:

- **Terminals / halls (#82 body, comment 3).** Union Station Transit Center
  and Wade Blank Civic Center Station are drawn as their real diagonal hall
  polygons, not disks or blobs. Bus lines end at the hall edge and no line
  is drawn through a hall. The below-ground fills are visible in both
  themes: light uses a beige wash clear of the streets; dark uses a fill a
  shade above the ground. `r82-union-z16-*`, `r82-union-z17-light`,
  `r82-civic-center-z16-*`, `crops/union-hall-light.png`,
  `crops/civic-center-light.png`. Downtown Boulder's above-ground hall is
  likewise a readable rectangle with routes round it
  (`r82-boulder-downtown-z16-*`).
- **Ramp circles / interchanges (#82 body, comment 2).** Federal & Colfax
  draws the route-30 terminal loop as one clean little loop at the
  Colfax-Federal transfer center, not the old knot of routes; Colfax at
  I-25 is a clean cross; Federal at I-70 is a straight through-line with no
  circle. `r82-federal-colfax-z14-dark`, `r82-federal-colfax-z16-light`,
  `crops/federal-colfax-loop-light.png`, `r82-colfax-i25-z16-light`,
  `r82-federal-i70-z16-light`.
- **Hooks at Park-n-Rides and halls (comment 4).** The named short ends are
  drawn as short turns to the place they serve: route 100 at Arvada Ridge,
  route 24 at Hwy 470, and 120X/FF/LD1/LX2 at Union all end at their
  station/Park-n-Ride/hall rather than running on as a stray stub
  (`r82-arvada-ridge-z12`, `r82-route24-end-z12`,
  `r82-union-120x-z12-dark`). This is the by-design reading recorded in
  the issue, not a fault.
- **JUMP in Boulder (comment 4's open follow-up).** The old driveway hook is
  now a clean school loop with a real stop on it: JUMP leaves Arapahoe Rd,
  loops through the Boulder Technical Education Center stop (GTFS stop
  16938, 21 m off the loop) and returns. The loop is in RTD's own route
  shape, so drawing it is truthful; it no longer reads as an end bending
  into a driveway. `r82-jump-loop-z16-light`,
  `crops/jump-loop-light.png`.
- **The two road “steps” (comment 4).** Route 8 at I-70 and NB at Nederland
  are continuous lines with a jog exactly at the junction, RTD's own
  geometry, as the issue itself concluded (`r82-step8-z12`,
  `r82-step-nb-z12`). No break is drawn.
- **Widths near stations and part-time lines.** Union/Civic Center show
  steady route widths through the halls and their line packs; no separate
  edge-riding part-time strand appears (the sheets draw one band per street;
  shared-street frequency is #131). No named place in #82 showed a residual.

Rider consequence: none found. Identities, stations, terminal places and
the school loop are drawn as RTD has them; the parked classic knots,
driveway hook and faint halls are gone. No new issue against the current
drawing is needed for #82.

### Checks that would catch a regression

- The current-cross-zoom corridor check (`npm run check:cross-zoom`) for
  line continuity through the hub and interchanges.
- `npm run check:screen` (weekly) for drawn/hub/terminal classes.
- `npm run check:accuracy`, which allows the street graph's simplified
  loops/ramps within 250 m and would flag a genuinely lost or moved line.

## Ready-to-post comment for #82

```text
Recheck on today's current map (/, map code e5ffb6b, real RTD data built
2026-12-12; qa/161-recheck-c/REPORT.md with pictures, 19 captures read):

FIXED. Civic Center and Union Station are real hall polygons with bus lines
ending at their edges, clearly visible in light and dark (below-ground wash
included); Downtown Boulder's hall reads too. Federal & Colfax is one clean
route-30 loop at the transfer center, Colfax/I-25 a clean cross, Federal/I-70
a straight through-line. The named short ends (100 at Arvada Ridge, 24 at Hwy
470, 120X/FF/LD1/LX2 at Union) end at the place they serve, as recorded here.
The JUMP follow-up is now a boarded school loop at Boulder Technical Education
Center (GTFS stop 16938, 21 m on the loop) drawn from RTD's own shape, not a
driveway hook. Route 8 and NB jogs are continuous RTD geometry, as concluded
before. No parked fault shows; no new issue needed against the current drawing.
```

---

## Also rechecked while here: #194 (closed)

#194's done-when is a first visit under about 300 KB of basemap tiles with no
tile fetched twice. The ground is now the site's own (`public/tiles/ground`,
built from the committed basemap pack), not a third-party tile host. A cold
browser context at 390×844 asked for **6 ground tiles, 93,702 bytes total
(about 94 KB), 6 unique URLs, no duplicate fetch**, with service workers
allowed and blocked (the deferred keep hand-off also ran for 6.5 s). Probe:
[probe-194.mjs](probe-194.mjs). The r82-opening captures are the same fresh
first visit. This confirms the closed issue is fixed on the current map.

## Method limits (honest scope)

- Captured 44 shots (22 places × 2 themes), all 200, 0 page errors through the
  range-capable static server. Read 19 personally (listed above), plus the JUMP
  crop. Captures not read are committed; no verdict rests on one alone.
- The first local attempt through `wrangler pages dev` logged `Failed to fetch`
  because that server does not answer PMTiles range reads; those images were
  replaced by the range-server capture above. The `#194` probe is independent
  of archive serving and still measured 6 first-visit ground tiles.
- Not run: `check:map`, `check:screen`, `check:accuracy` (recheck-only job; no
  map code changed). `npm test` was run: 1731/1731 pass after
  `node scripts/vendor.mjs`; the first run's 2 failures were the empty
  gitignored `public/vendor/`, not the code. The checks named above are the
  detectors that would catch a regression, not results from this run.
- Chromium with software GL at a 390×844 CSS viewport, not a physical
  iPhone/Safari. The Classic rechecks used the same basis.
