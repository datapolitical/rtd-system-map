# Live audit a9cc — https://map.chrisfnicholson.com (2026-12-15)

Live `deploy-manifest.json` at capture time: commit
`a9ccb7d0acfa1501936b7f5d1111b1e4da2c936d`, branch `main`, `dirty: true`,
built `2026-12-15T19:15:28.696Z`, deployed `2026-12-15T19:35:02.324Z`.
This is the build the branch suffix `a9cc` names.

## Method

`capture.mjs` (this folder), following the sheet-map live pattern in
`qa/live-baseline-1215/capture.mjs`: live base URL, fresh browser context
per frame, wait for `sheetsReady` / `#poster` gone /
`isStyleLoaded() && areTilesLoaded() && !isMoving()`, then the transit>0
gate from `qa/journeys/prototype.mjs` (`assertTransitDrawn` on rendered
features of `route-/rail-/bus-/transit-/sheet-/line-/stop-` layers)
before any screenshot counts. Chromium via `chromiumArgs()`
(`qa/perf/browser-args.mjs`), `browserName: 'chromium'`, viewport
390×844 at deviceScaleFactor 2, analytics stubbed
(`qa/lib/analytics.mjs`). No dependencies were installed. No local
server was started (the captures are of the live site, as in
`qa/live-baseline-1215`), so the assigned `PORT`/`LIVE_PORT` were unused
and there is nothing to stop. All five PNGs were read directly; machine
records are in `results.json`. Coordinates: Union hall anchor
39.7536/−105.00067 from `qa/762-hall-captures/capture.mjs`; South Platte
point −104.99691/39.76253 from `qa/live-baseline-1215` (verified below by
the water-name query); Parker 39.518443/−104.761269 from
`qa/331-planned-places/capture.mjs`.

## Per-frame verdicts

| Frame | Transit gate | Drawn? | Labels |
|---|---|---|---|
| `opening-light.png` — default view, light | 2176 PASS | Yes: full coloured network (A/B/C/E/G/N/T/W, FF) on ground roads/water/parks, no loading sketch or pill | Correct: THORNTON, Westminster, WHEAT RIDGE, LAKEWOOD, Union Station with A B G N C E W chips, Alameda, I-25 / Broadway, Evans, Englewood, Littleton / Downtown, Southmoor, Garrison / Lamar / Perry, I-25, I-270, US 285. None struck through or overlapping. **PASS** |
| `opening-dark.png` — default view, dark | 2001 PASS | Yes: same network and placements in dark theme, lines bright and readable | Same names as light, all readable against the dark ground. **PASS** |
| `union-hall-z15-light.png` — `#15/39.7536/-105.00067` | 318 PASS | Yes: grey NW–SE hall footprint with rail lines at its SE end and bus lines at its NW end | Two "Union Stn" labels (short form of the rendered `Union Station` on `station-3.5`/`name-3.5`, hall feature `Union Station Transit Center` on `hall-3.5`): one over the NW (bus-concourse) end, one immediately east of the A B G N chip stack at the SE (rail) end — each tied to its own end of the hall, neither crossed by a line. 20th St, Wynkoop St, Blake St, Market St, 15th St and the route lists (15, 19 · 15, 19, 28, 32, 44 · 1, 20, 23 · 1, 6, 9, 10, 23, 43) are clear. Minor: "Riverfront" is clipped to "rfront" at the extreme left edge (continues off-screen). **PASS** |
| `south-platte-river-z15-light.png` — `#15/39.76253/-104.99691` | 440 PASS | Yes: pale-blue river band crossed by the B/G/N/A lines | "South Platte River" in italic along the river (`water-name-3.5`: 1 rendered feature) — the correct river, clear of the lines. Park Ave West, 20th St and the Union Station North neighbourhood name also correct. **PASS** |
| `parker-planned-z10-light.png` — `#10/39.518443/-104.761269` | 462 PASS | Yes: R/E lines west, Lone Tree City Ctr, E470, dashed boundary, grounds | "PARKER" is present and readable (the dashed boundary passes behind its halo between P and A, not through a letterform), **but it is not at the planned bottom-left side**: it rendered only on the fallback `place-1` layer (`text-anchor: center`) with properties `{class: city, name: Parker, rank: 11}` — no baked `side`. The planned layers exist in the style (`place-*-planned`, anchor `["get","side"]`) but rendered **0 features** in this view (`plannedRenderedTotal: 0`, `place-1-planned`: none), and the glyph is centred on the place point (which projects to the screen centre). Contrast `qa/331-planned-places/REPORT.md`, where Parker stands clear to the right of the dashed line at its planned side. **FAIL (planned placement not live at Parker z10)** |

Opening camera in both themes: zoom 10.25, centre −105.001777/39.745932.
Zero page errors on every frame; `#poster` absent in every frame.

## Summary

4 of 5 frames pass. The one defect found is Parker: on live build
a9ccb7d the planned-side placement (`bottom-left` from z8.75) does not
draw — the live ground tile carries no `side` for Parker, so the
centre-anchored fallback `place-1` draws it instead. The label still
reads correctly and is not struck through, so this is a placement
regression versus the baked-tile evidence in
`qa/331-planned-places/`, not a missing-label fault. No code was
changed (audit only, per the task); the fix belongs to whatever build
step bakes `side` into the published ground tiles.

Run: `node qa/live-audit-a9cc/capture.mjs` — outputs `results.json` and
the five PNGs in this folder.
