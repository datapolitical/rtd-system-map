# #578: naming the Civic Center and Downtown Boulder bus halls from zoom 13

What this folder holds, and what it shows.

## The change

Civic Center's and Downtown Boulder's halls have been drawn since zoom 12
(#568) but were named only from sheet 3 (zoom 14). Chris chose `from13` on
2026-12-16 (reask-578-594-pictures): name them from the zoom-13 drawing. The
map redraws at whole zooms (12, 13, 14), so thresholds of 12.5 and 13 give
byte-identical pictures without an edge crossfade; the zoom-13 drawing is the
earliest that can carry the name, and at 12.7 the zoom-12 drawing still has
none.

- `scripts/lib/sheets.mjs`: `SIZES.hallNameFrom` is 13 (the zoom-13 drawing's
  own zoom). The `hall-label` feature keeps its `r` (the hall's reach), so the
  page sets the name clear of the room, and a hall that is a rail station's
  (Union Station's concourse) still gets no hall label.
- `public/js/sheets/style.js`: `HALL_NAME_FROM` is 13. On the zoom-12 drawing
  the hall-label layers are gated to it both as their layer `minzoom` and as
  `rtd:from` metadata. `growsAt` keeps the band before the name (12), so the
  name appears whole at 13 rather than fading in from 13 to 14.
- `public/js/sheets/drawing-handoff.js`: the handoff rewrites every band
  layer's minzoom as drawings swap, so it honors a layer's own first zoom
  (`rtd:from`) inside its band. Since #808 also crossfades hall labels at
  drawing edges, the gate is keyed by layer base so a neighbour's copy cannot
  fade the name in from 12.5 either.
- One carried label: the lettering plan has the same hall label from 13 to 16
  (`hall-label:Wade Blank Civic Center`, `hall-label:Downtown Boulder`), so
  nothing is doubled at 14 and Union's station name is not repeated.

## Before and after pictures

`after-*.png` is the page from this branch's build; `before-*.png` is the same
page from a rebuild of the same data with only `hallNameFrom` set back to 14 -
the old behaviour under the same code, so the pair differs only by this
change (checked: the zoom-12 and zoom-13 drawings differ only by the two
hall-label features). Both are the `/` page, Chromium, 390x844 at dpr 2,
light and dark, centred on the hall: Civic Center (`civic`), Downtown Boulder
(`boulder`), and Union Station (`union`, the control: its concourse is a rail
station's and must keep no hall name) at zooms 12, 12.4, 12.5, 13, 13.5 and
14.

`node qa/578-hall-names/capture.mjs <base> qa/578-hall-names after-` takes a
set; `node qa/578-hall-names/analyze.mjs qa/578-hall-names` measures each
pair by pixels into `pixels.json` (counts of changed pixels, their boxes,
each box's distance from the hall at the view's centre) and writes
`crop-{after,before}-<view>.png` around the hall.

## What the pixels say

Changed pixels per pair (after vs before; 0 means the two builds are
identical there). The 12.5 rows are 0 by construction: at that zoom the
zoom-12 drawing is in use and it no longer carries the name, while the
before build (from 14) never had it; the 13 and 13.5 rows are the measured
pairs from before this threshold change, unchanged because the name's size at
those zooms did not change:

| view | z12 | z12.4 | z12.5 | z13 | z13.5 | z14 |
|---|---|---|---|---|---|---|
| civic light | 0 | 0 | 0 | 2655 | 2270 | 0 |
| civic dark | 0 | 0 | 0 | 2669 | 2267 | 0 |
| boulder light | 0 | 0 | 0 | 3673 | 2945 | 0 |
| boulder dark | 0 | 0 | 0 | 3474 | 2619 | 0 |

- Below 13 nothing changes: the name is kept off at 12.5, in both themes, and
  the edge crossfade is held to the same gate.
- At 13 to 13.5 the hall name appears beside the hall (a text-sized box
  34-85 px from the hall's middle; at 13 the box is about 55x21 px, two rows of
  the name). Its halo covers the bus lines under it, as every label's halo
  does.
- At 14 nothing changes: the name there is the same label, carried.
- The `union` view is identical at 12.5 and at 14: Union's concourse keeps no
  hall label, and Civic Center's name no longer stands 2.3 km away in that
  view at 12.5.

The build's own placement is in `public/data/lettering-plan.json` (not
committed): `npm run check:plan` reports no overlapping label pairs, and
comparing the two builds' plans, only the two hall labels change (each
gaining stops at zooms 13 and up); no route list, street name, station name
or letter does.
