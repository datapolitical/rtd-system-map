# Badge contrast: real before/after evidence

WCAG 1.4.11 non-text contrast for the rim of a rail line's letter badge, for
lines with no casing. The rim is the outline that separates a badge from what
it sits on. Non-cased lines used the theme's ground colour as the rim; the
`colour-ground` screen check found 15 steady faults where that colour was
under 3:1 against water or a bus hall. This branch gives those badges a
computed rim colour, `badgeRim`, adjusted to clear 3:1 against both.

## What was captured

`qa/badge-contrast/run.sh` serves the live build with `wrangler pages dev`
and runs `capture.mjs` twice on the same targets and camera:

- **before**: `style.js` from the commit before `c.badgeRim` was introduced
  (the rim is the theme ground);
- **after**: this branch's `style.js`.

Targets are chosen from the built `sheet-4` data at the sheet's own camera
(zoom 16), never from a route list: two badges over water far apart, the
largest held group (Union Station), a flagged route over land, and two
distinct routes over plain land, each in light and dark. The page confirms
each point's ground (the `water` and `hall-4` layers) before the shot, and
every shot asserts that transit features are drawn (the opening view drew
2176). Each file is a full 390x844 CSS px page at DPR 2; the `-crop.png`
beside it is a 3x view of the badge.

The flagged routes' real placement in sheet-4 is
`{"B":{"water":0,"hall":1,"land":34},"R":{"water":0,"hall":0,"land":146},"T":{"water":0,"hall":0,"land":111}}`,
so R and T are never actually over water or hall. The water badges in this
build are A, G and N; B's one hall placement is in the Union Station group
that was captured. The water targets are therefore N, and the hall target is
the A+B+G+N group, not the detector's exact B/R/T pairs.

## Nominal contrast (the palette colour)

| theme | rim | vs water | vs hall | vs plain ground |
|---|---|--:|--:|--:|
| light | `#7b7a76` (was ground `#f5f3ef`) | 3.22 (was 1.20) | 3.02 (was 1.28) | 3.88 |
| dark | `#737b86` (was ground `#0e141d`) | 3.83 (was 1.13) | 3.06 (was 1.41) | 4.32 |

Both themes clear 3:1 against water and hall, the issue's criterion, and
stay clear against plain ground.

## Contrast as drawn

A halo is antialiased and the chip is translucent, so no pixel is ever the
pure rim colour. The measurement isolates the rim instead: everything but
the rim is identical between the before and after captures, so in each of 32
rays it takes the pixel where the two images differ most, and measures that
pixel against the ground just outside the badge. `results.json` holds every
ray's numbers; the median per target:

| theme | target (route, ground) | nominal | drawn median | rays clearing 3:1 |
|---|---|--:|--:|--:|
| light | water-1 (N, water) | 3.22 | 1.69 | 0 |
| light | water-2 (N, water) | 3.22 | 2.16 | 0 |
| dark | hall-group (A+B+G+N, hall) | 3.06 | 1.76 | 0 |
| dark | flag-T (T, land) | 4.32 | 2.47 | 2 |
| light | land-1 (E, land) | 3.88 | 1.83 | 3 |
| light | land-2 (W, land) | 3.88 | 1.81 | 1 |
| dark | land-1 (E, land) | 4.32 | 2.05 | 5 |
| dark | land-2 (W, land) | 4.32 | 1.99 | 2 |

The before rim was the ground colour, so it was 1:1 on land and 1.20 (water)
or 1.41 (hall) by palette. The drawn edge is a real improvement, but it does
not reach 3:1: the 1.5 CSS px halo at DPR 2 leaves a half-covered pixel,
the same reason `test/letter-badges.test.mjs` records that the cased discs
use a wider 2.75 px halo. This is a limit of the current rim width, not of
the new colour; widening the non-cased halo the way the cased one was
widened is the follow-up if the drawn edge must itself clear 3:1.

## Visual judgement

Before, over water, the badge edge disappears into the water: the chip reads
as a floating translucent square. After, the grey rim reads as a clean
outline around every chip, light and dark, and in the hall group each chip
keeps its own edge. On plain ground the rim is subtle and not heavy or
muddy: it separates the chip without becoming a second border. No capture
was graded without inspecting it.

## Files

- `before-*.png` / `after-*.png`: full-page captures, same target and camera;
- `*-crop.png`: 3x badge crops;
- `results.json`: targets, placements, palette, and per-target ray measurements
  (`nominalContrast`, `contrast`, `minContrast`, `maxContrast`,
  `anglesAtLeast3`, `rimRgb`, `groundRgb`).
