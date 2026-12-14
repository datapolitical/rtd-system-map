# Letter badges against the ground

Nightly `colour-ground` fault, 2026-12-12 ("rail line letter badges are too weak
against the ground"), fixed on branch `jobs/682`, 2026-12-14.

## The fault

A rail line's letter disc keeps RTD's own colour in the light theme, but it had
only a ground-coloured halo: no casing, while the line itself gets a darker
same-hue casing where it needs one. A pale disc therefore sat on the pale
ground with nothing between them. WCAG 1.4.11 wants 3:1; the discs reached:

| line colour | against land `#f5f3ef` |
| --- | --- |
| R `#C4D600` | 1.46:1 |
| C `#F79239` | 2.08:1 |
| A `#57C1E9` | 1.86:1 |
| G `#F6B221` | 1.68:1 |

The detector modelled the held `letter-chip` as the badge (not the big end
discs), so it named one group per colour; the fix covers the square, the circle,
the continuous disc and the chip.

## The fix

`public/js/sheets/style.js` (`badgeCasing`): the disc's rim is the line's own
casing from `railInk`, the ground where the line has none (every dark-theme
line, and lines the light theme does not case). It fades with the line off a
pick, like `railCasing`. Deriving it from `railInk` keeps it RTD's data; no
colour, route or letter is named in the code. The casing colours reach 3.82:1
against every light ground, so the rim passes wherever a disc does not.

The detector now measures the badge on its disc and its rim
(`qa/screen/lib/steady-style.mjs`, `qa/screen/detect/colour-ground.mjs`), which
is what makes the pass meaningful: the rim is part of the mark, as a station
mark's halo is. `test/letter-badges.test.mjs` fails without the style fix.

## Evidence

`node qa/screen/steady.mjs --only colour-ground --no-feed` (this tree):

- before: 276 faults (R, C, A and G badges, light theme, 69 ground/drawing
  pairs each): `before/steady-summary.json`
- after: 0 faults: `after/steady-summary.json`

Captures, one scripted run at 390x844, DPR 3, Chromium (same cameras before and
after); themes light and dark; opening, downtown z12 and z14
(`#14/39.7536/-105.00067`), river z12 and z14 (`#12`/`#14/39.7525/-105.0085`).
`crop-opening-*-row` in each folder is the Union row of chips enlarged. The dark
captures are byte-identical before and after (as intended; the light theme's
casing is what changed), save a millisecond of render timing on `dark-river-z12`.

## What was run

- `node --test test/letter-badges.test.mjs`: 3 pass.
- `npm test`: 1560 pass, 3 skipped, 0 fail.
- `npm run check:recall`: could not run here. Its fixture `430ea4a` builds from
  real data and failed fetching `tiles.openfreemap.org` (`UND_ERR_CONNECT_TIMEOUT`)
  in this environment, so it produced no score. The detector change widens what
  counts as a badge's outline; it does not move a threshold.

## Seen, not fixed

`public/js/sheets/main.js:1144` throws `stationEntries is not defined` on load
(should read `keySlotCode.stationEntries`). It predates this branch, is outside
this fault, and is left for its own issue.
