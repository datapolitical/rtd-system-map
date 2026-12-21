# #1099: whole-district place names, re-measured

Everything here was captured on current main (this branch is
`mac/1099-auto-whole-district-views-re-12210401`, from 06ca787db) with the
committed ground and the live build's RTD data on disk, rebuilt through
`npm run build:sheets` so the sheets, the lettering plan and the place-name plan
are current main's. Chromium, 390x844 (phone, dpr 2) and 1280x800 (desktop,
dpr 1), light and dark.

- `capture.mjs` opens the map at the hub, measures every city or town in view
  and takes the pictures (`node qa/1099-whole-district/capture.mjs before`).
- `report.mjs` writes `table.md`: one table per view, one row per name, with the
  ground's own rank (lower is bigger, the build's only population order).
- `before/` and `after/` hold `results.json` and, for every view, `<view>.png`
  and `<view>-no-place.png` (the same map with the place text's opacity at 0, a
  paint-only pass, so the difference between them is exactly the place ink).

## Method

For each view the capture records:

- every city/town feature the active place layer's source holds that projects
  into the screen (with a margin), its class and rank;
- each clause of the style's place filter, tested one at a time on that source
  (class, a name a station takes, a register entry, the district, the planned
  side, the screen-edge clause);
- the names `queryRenderedFeatures` says were placed;
- pixel proof: the changed pixels between the two pictures, cut into connected
  pieces and each piece given to the nearest placed name. A name counts as
  drawn only when its own glyph ink is in the picture.

`D` drawn, `P` placed but no pixels, `E` left off at the screen edge, `S` its
name is a drawn station's, `N` its name is a station's but the station is not
drawn, `X` outside the district, `O` off screen, `-` other filter.

## What current main does now

The plan first: `npm run build:basenames` places **707 names, 0 dropped**
(59 city, 286 town, 59 suburb, 3 quarter, 300 neighbourhood). The old
mid-December list ("Boulder, Arvada, Englewood, Northglenn, Sheridan placed;
Denver, Aurora, ... had no room") is gone: every city and town has a spot in the
plan since #949 and #1039.

Rendered, light (dark draws the same names), counts per view:

| view | in view | drawn | placed, no pixels | left off at edge | station-named | station not drawn | outside district | off screen |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| opening (z10.25) phone | 19 | 10 | 1 | 1 | 2 | 1 | 0 | 4 |
| whole district phone | 18 | 7 | 0 | 1 | 0 | 0 | 1 | 9 |
| z8.75 phone | 15 | 5 | 1 | 2 | 0 | 0 | 1 | 6 |
| z9.5 phone | 8 | 4 | 0 | 1 | 0 | 0 | 0 | 3 |
| z10 phone | 23 | 12 | 0 | 1 | 2 | 1 | 0 | 7 |
| z11 phone | 11 | 2 | 0 | 1 | 2 | 0 | 0 | 6 |
| opening (z10.25) desktop | 21 | 15 | 0 | 0 | 2 | 1 | 0 | 3 |
| whole district desktop | 21 | 9 | 0 | 0 | 0 | 0 | 7 | 5 |
| z8.75 desktop | 24 | 9 | 0 | 0 | 0 | 0 | 10 | 5 |
| z9.5 desktop | 13 | 8 | 0 | 0 | 0 | 0 | 3 | 2 |
| z10 desktop | 29 | 17 | 0 | 1 | 2 | 1 | 0 | 8 |
| z11 desktop | 13 | 7 | 0 | 2 | 2 | 0 | 0 | 2 |

At the whole-district view every name the ground carries at that drawing is
drawn on both themes and viewports (7 on a phone, 9 on a desktop, including
Denver, Aurora, Boulder, Broomfield, Lakewood, Thornton, Longmont, Parker,
Nederland). The remaining non-drawn names are explained by the table:
off screen, outside the district (the whole sheet names only the district's
towns, by design), left off whole at the screen edge (Chris, 2026-11-20: a name
that would be cut is left off), or sharing a station's name (style.js: "A place
that shares a station's name is not lettered twice"). None is dropped by
collision: the planned layer draws every planned name it is not filtered from.

Two leftovers are worth a follow-up, both older than this issue:

- **Broomfield at the opening** (phone, both themes) is placed but has no
  pixels: it sits under the search bar. Station names are kept off the page's
  controls (`main.js`, `namesOffChrome`), town names are only kept off the
  screen edge, and the planned layer allows overlap. Rank 11.
- **Sheridan** (z10 phone and the opening) is left off because a station is
  named Sheridan, but that station's name is not drawn at those views (`N`).

## What changed

At the whole-district frame's edge a largest city (class city, rank at most
`PLACE_MAJOR_RANK`) now stands on a side that sets its text inward, and the
screen-edge rule measures the side a name actually stands on. Details and
evidence are in `docs/decisions/2026-12-21-1099-whole-district-inward-sides.md`.

Before/after, the only differences across the 24 views:

- **BOULDER**, hub-centred z8.75 phone view: left off (`E`) -> drawn whole
  (1488 px light, 1486 px dark).
- **AURORA**, whole-district phone view: drawn but cut at the right edge ->
  left off whole (`E`). The old picture showed "AUROR" with the A cut; the
  measured box of its `left`-side text ends 16 px past the screen. This follows
  the 2026-11-20 rule, but Aurora is then unnamed at that view.

## Decision needed: Aurora at the phone whole-district view

Aurora's only clear sides extend left into downtown, where the plan finds no
room at full size (it moves 4.5 km before a side clears). At the whole-district
view its anchor is at x = 321 of 390 with `left` text of about 75 px plus an
11 px gap, so the text ends at about x = 406.

Options, with what each costs:

- **a. Accept.** Aurora is drawn at the desktop whole view and at the phone
  view when panned slightly (at the hub-centred z8.75 it fits by 1 px), and is
  left off only at the exact phone whole-district framing.
- **b. Smaller size at the widest drawings.** At about 9.9 px (from 12.5) the
  text ends at x = 390 and fits; but the region's second city would then be
  smaller than every minor town's name (10.5 px).
- **c. A leader.** Let AURORA stand in open space with a line to its point; a
  new feature, and the plan has no leader today.

## Checks

- `npm run check:plan`: exit 0, 0 overlapping pairs, 0 unexplained side changes,
  the same single pre-existing gave-way change and unrecorded zoom change as
  unmodified HEAD.
- `npm run check:recall`: nothing worse than baseline.json.
- `npm test`: 2282 tests, 2278 pass, 0 fail, 4 skipped.
- `node --test test/basenames.test.mjs`: 26 pass; the new #1099 test fails when
  the inward search is disabled and passes with it.
