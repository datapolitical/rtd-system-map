# #947 Station names missing at some zooms

Scorecard 2026-12-19 findings, confirmed on the live site (`000f8498`, settled
captures, 390x844, light and dark) and on this branch's own build before the
fix. Captures: `before/` and `after/`, one per view and theme, from
`capture.mjs` (the camera is each scorecard view's: v05/v06 z12 hub, v07/v08
z14 hub, v15/v16 sample, v25/v26 sample, v37/v38 sample).

## What was wrong

A station name is dropped whole by the page when its measured box (`bx` in
the tiles) is not on the screen (main.js, namesOffChrome, #435). Two build
habits made boxes reach past a phone's edge even where the station was well
in frame:

1. **A long name was set on one row.** The single row of "Ball Arena /
   Elitch Gardens" reaches 157 px left of its station; at the z12 hub camera
   (station x 104) its box started at -52, so the name was dropped. At z14,
   "Empower Field at Mile High" reaches 196 px left; at its sample camera
   (station x 141) the box started at -60 and it was dropped even when the
   station was centred (-1). The two-row forms of the same names were
   already made, but the one-row form scored better on ink alone, and
   nothing counted how far a name reaches.
2. **A name was judged by its row of terminus letters.** Union Station's
   words are 83 px wide, but its seven terminus chips run 170 px to the
   right of the station. At the z14 hub camera (station x 228) the box ended
   at 398, 8 px past a 390 px phone, so the name was dropped while its chips
   were still drawn.

## The fix

- `scripts/lib/sheets.mjs` (station names): a candidate's text costs
  `nameReachCost` for each pixel it reaches past `nameReach` (100 px) from
  its station, so a two-row form of the same name wins where the one-row
  form would reach across a phone. Nothing is forced: ink, collisions and
  the chosen side still decide, and a name with no narrower form is set as
  before.
- `scripts/lib/sheets.mjs` writes `tx`, the box of a name's words alone
  (without the row of letters), beside `bx`; `public/js/sheets/keepout.js`
  can measure by either; `public/js/sheets/main.js` keeps the name by `tx`
  and its letters by `bx`. Older cached drawings without `tx` are measured
  by `bx` as before.

## Before / after

(TODO after the rebuild.)

## Recorded reasons (not fixed here)

- **Sky Ridge, z14 sample (v37/v38).** The station sits at y 810, under the
  bottom controls (top 772); its name box 786..800 is under them too. The
  name is dropped in both themes on this build, which is right: nothing a
  rider needs belongs under the buttons. The 2026-12-19 card saw it in dark
  squeezed between the locate and Key buttons (and not in light); showing it
  there is the defect, and the theme difference comes from when the drop
  filter last ran, not from the name's place.
- **Belleview, z14 sample (v25/v26).** The red T disc (a line letter, at
  (170, 367)) sits on the top-right corner of Belleview's name box
  (113..171 x 366..399), covering the last letters. The joint lettering plan
  audits the option pass; the final drawing re-places the name on the side
  the plan chose afterwards, and the letter is not planned against that
  final place. Fixing it means a final letter pass after the names (or
  planning the letters against the final sides), which is a bigger change
  than this issue and would need its own recall measurement.

## Tests

- `test/sheets.test.mjs`: "a name that would reach across a phone is set
  where it reaches less (#947)" and "a station name carries the box of its
  words alone, inside its whole box (#947)".
- `test/keepout.test.mjs`: "a station name is judged by its words for the
  edge, its letters by the whole box (#947)" and the fallback to `bx`.
- All four fail on the branch before the fix (see the red run in the job
  report) and pass with it.
- `npm test`: TODO.

## Rebuild

`npm run build:sheets` (the drawn sheets changed); the committed tiles are
not part of the repo, as usual.
