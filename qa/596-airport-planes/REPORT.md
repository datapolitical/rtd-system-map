# #596 — airport plane marks repeat on every line piece

Base `c76cd1d` (main), branch `jobs/779`. Dev server `npm run dev` (wrangler pages
dev) on port 8788; 390×844 at 2× Chromium, Live off, light and dark, real built
RTD data. Captures use `?tiles=loose`: local PMTiles range requests abort under
wrangler and leave the map blank, which is unrelated to this mark change.

## Mechanism

The old style placed the plane as a line symbol with `symbol-spacing` 260–320 px.
MapLibre restarts that placement on every feature piece, so the segmented airport
terminal loops got a plane per piece: about 11 at DIA z14 and several on the
Downtown Boulder hall corners, competing with stop dots and turn arrows. The
issue's before pictures (`qa/160-z14-16/`) and this capture's before set show it.

## Fix

- The build (`scripts/lib/sheets.mjs`, `airportPlaneMarks`) now emits one
  `airport-plane` Point for each continuous stretch of the airport routes'
  drawn lines, not a line-spaced symbol. Airport routes still come from RTD's
  `SKYRIDE` category; marks and their routes come from the drawn bus features
  and stops, never a route list or coordinates.
- A mark goes on a straight segment at least 36 px long, clear of every stop
  by `AIRPORT_PLANE / 2 + 14` px and clear of line ends. Mark candidates are
  scored by a shared airport-stop hub, then clear-run length, then nearby
  airport stops. Marks that coincide (within 320 px on sheet 4, 200 px
  elsewhere) merge their route lists, so DIA's AB and AT share one plane.
- The style (`public/js/sheets/style.js`) draws the points with
  `icon-rotate: ['get', 'angle']`, `icon-rotation-alignment: 'map'` and no
  `symbol-placement`; the build supplies the segment angle. The paired-line
  offset is kept so a plane beside the express stays on the airport bus's line.
- `test/sheets.test.mjs` pins one plane on a synthetic segmented SkyRide route,
  on the straight, clear of a stop, and checks the point-symbol style.

## Evidence (after; `shots-after/index.json`)

`queryRenderedFeatures` on every `airport-plane-*` / `pair-plane-*` layer:

| view | z14 | z15 | z16 |
| --- | --- | --- | --- |
| Denver Airport, light + dark | `AB, AT` | `AB, AT` | `AB, AT` |
| Downtown Boulder, light + dark | none | none | none |
| Arapahoe (held-out), light + dark | none | none | `AT` |

- DIA now shows exactly one plane at each zoom in both themes, on a straight
  clear of the A Line end, stop dots and arrows (read in pixels).
- Downtown Boulder shows no plane in this frame at z14–16. The AB stretch's
  one mark is placed on a clear straight south of the frame at z15/z16
  (built positions `-105.2624,39.9983` and `-105.2714,40.0054`); it is at
  most one per stretch, no hall-corner repetition, and stop dots/arrows are
  clear. z14 uses the z14 drawing, whose only airport mark is DIA.
- The held-out Arapahoe stretch gets one `AT` mark at z16, with no captured
  view showing a repeat. The merged `AB, AT` mark at DIA confirms the hub
  preference came from stop data, not a hardcoded airport.

Before images are in `shots-before/`, taken with `public/js/sheets/style.js`
from `c76cd1d`; they show the repeated line-spaced planes at DIA and Boulder.
After images are in `shots-after/`. `capture.mjs` regenerates either set;
the before set needs the old style swapped in.

`npm run build:sheets` rebuilt the drawings and tiles from this code. Generated
opening-view files (index.html, OG image, icons) are left out of this feature
commit as on other feature branches; the build regenerates them for deploy.
`npm test`: 1650 passed, 0 failed, 3 skipped.

## Limits

- Stills only; no pinch-in-motion capture.
- The local `?tiles=loose` workaround is a local-serving defect, not this fix.
- A future RTD drawing change can move a stretch's best clear segment; the
  build follows the data, so the plane may move out of a given viewport while
  staying one per stretch.
