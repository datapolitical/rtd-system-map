# #578: naming the Civic Center and Downtown Boulder bus halls from zoom 12.5

What this folder holds, and what it shows.

## The change

Civic Center's and Downtown Boulder's halls have been drawn since zoom 12
(#568) but were named only from sheet 3 (zoom 14). This change puts the name
in the zoom-12 drawing (the first that serves 12.5, where a transit center
appears, DESIGN.md "By zoom level") and keeps it off the page below 12.5:

- `scripts/lib/sheets.mjs`: `SIZES.hallNameFrom` is 12 (the drawing's own
  zoom). The `hall-label` feature keeps its `r` (the hall's reach), so the
  page sets the name clear of the room, and a hall that is a rail station's
  (Union Station's concourse) still gets no hall label.
- `public/js/sheets/style.js`: the hall-label layer exists on the zoom-12
  drawing, gated to `HALL_NAME_FROM` = 12.5 both as its layer `minzoom` and as
  `rtd:from` metadata.
- `public/js/sheets/drawing-handoff.js`: the handoff rewrites every band
  layer's minzoom as drawings swap (0 for the active drawing, 24 for the
  rest), so it now honors a layer's own first zoom (`rtd:from`) inside its
  band. Without this the name would show from 12.
- One carried label: the lettering plan has the same hall label from 12 to 16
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
identical there):

| view | z12 | z12.4 | z12.5 | z13 | z13.5 | z14 |
|---|---|---|---|---|---|---|
| civic light | 0 | 0 | 2342 | 2655 | 2270 | 0 |
| civic dark | 0 | 0 | 2279 | 2669 | 2267 | 0 |
| boulder light | 0 | 0 | 2763 | 3673 | 2945 | 0 |
| boulder dark | 0 | 0 | 2678 | 3474 | 2619 | 0 |

- Below 12.5 nothing changes: the name is kept off to 12.4, in both themes.
- At 12.5 to 13.5 the hall name appears beside the hall (a text-sized box
  34-85 px from the hall's middle; at 12.5 the box is about 55x21 px, two
  rows of the name). Its halo covers the bus lines under it, as every
  label's halo does.
- At 14 nothing changes: the name there is the same label, carried.
- The `union` view at 12.5 also changes, but not for Union: Civic Center's
  hall name stands 2.3 km away and shows in that view (the box's ink is the
  name colour). At 14 the Union pair is identical, and the lettering plan
  holds no hall label for Union's concourse.

The build's own placement is in `public/data/lettering-plan.json` (not
committed): `npm run check:plan` reports no overlapping label pairs, and
comparing the two builds' plans, only the two hall labels change (each
gaining stops at zooms 12 and 13); no route list, street name, station name
or letter does.
