# Issue #321 — Nine Mile list at zoom 12: fixed

The list `133, 135, 139, 483, AT` is now set at zoom 12 on S Parker Rd at
Nine Mile (and a like list on Colfax Ave at the Colfax station), truthfully,
with no other zoom-12 label lost or moved. Principle 4 (every label belongs
to one thing) is what the fix is built on; Principle 1 is kept by requiring
the glyph itself to carry every route named.

## What the issue and job 470 established (re-read first, not repeated)

- Chain (zoom 12, Parker Rd through-street): `35 83D` label mid at 32.1px,
  target run 111.8–142.7px (mid 127.2px, 31px ≈ 455m), subset run to 217.9px.
  Grown one-row placement mid is 164.9px, 133px from the west label —
  inside the 170px spacing, and the truthful window (glyph must include the
  AT piece, which ends at 142.7px) closes short of 202.1px.
- Job 470 rejected: spacing exemptions (mini branch +76 at z12), priority
  changes (grown-first +210/−209; homeless-first +145/−150 and a
  truth-failing ten-route label), stepwise subset growth (AT on none of
  its glyph; 7 glyph-truth mismatches). Its homeless+glyph+coverage
  candidate placed the list in data (+17/−0, plan/tests clean) but the page
  dropped it in the Nine Mile / Colfax station-name zones.

## What was tried here

1. **Homeless + coverage in the builder** (`labelRuns`, scripts/lib/sheets.mjs):
   after every spaced label is placed, a run no label sits on whose place is
   within `every` of a placed label may still be set grown — only where
   (a) its glyph stretch overlaps a piece carrying every route it names,
   (b) its glyph clears every placed label's glyph on that street by 4px,
   and (c) in `drawSheet`, its figures' band (beside's quarter-reach out)
   clears every station name's box. Such labels are tagged `homeless`.
2. **Page-side station-name zone rule** (public/js/sheets/style.js): tagged
   lists get their own layers (`bus-number-homeless-*`, `bus-stack-homeless-*`,
   literal `text-allow-overlap: true`), placed after the station names;
   the plain layers exclude tagged lists and are otherwise unchanged.
   (An expression-valued `text-allow-overlap` breaks MapLibre's placement
   worker in this build — verified, hence the layer split.)
   `public/js/evaluate.js` gains the `has` operator the tagged filters use.
3. **Shorter stacked rendering — tried, rejected on measurement**: forcing
   the homeless pass to two rows places 13 other stacks downtown but not
   the target (its glyph bends >2px off its chord, which stacked rows
   forbid), so stacked was not shipped.

## Measured label diffs (real RTD data on disk; no `build:data` needed)

Zoom 12, before → after (`drawSheet` at sheet 2, unpatched vs patched):
**662 → 677 labels (+15 / −0)**. The 15 gained, all tagged `homeless`:

`133, 135, 139, 483, AT` (Nine Mile) · `10, 15, 15L, 20, FF` (Colfax Ave) ·
`11, 21, 130` · `133, 169, 169L` · `19, 104L` · `204, 205, AB, BOLT` ·
`28, 43, 65` · `287, AL, LD1` · `287, LD1` · `30, 31, 36` · `323, 327` ·
`37, 42, 45, 121, AT` · `3L, 52, 83D, 83L` · `51, 53, 92, 100, FF, LD1` · `6, 40`

By pixels at zoom 12 (light, each gained label centred, read by me):
14 of the 15 draw. The exception is `37, 42, 45, 121, AT` at
40th/Airport (qa/.scratch/issue321/spot-37-AT.png): it is placed in the
data but the page does not set it — its glyph turns 87° (18.6px off its
chord; every drawn one is ≤64° / ≤11px). It draws nothing and harms
nothing; it is the one counted gain that is not visible.

All drawings (tagged `homeless` features in the rebuilt sheets):
zoom 8.75: 8, 10: 19, 11: 17, 12: 15, 13: 14, 14: 6, 15: 8, 16: 14.
Lettering plan (unpatched → patched): route lists 8573 → 8606 (+33 unique),
street names 3266 → 3263 (−3, at zoom 16 handover), total labels
12688 → 12718, placements 24920 → 24983, still 3 street names lost,
0 overlapping pairs. `node scripts/check-plan.mjs` exits 0.
Only zoom 12 was pixel-checked spot by spot (below); other zooms rest on
the plan check, not on screenshots — stated plainly.

## Captures (390×844, zoom 12, read by me; Nine Mile and Colfax)

Before (unpatched build): `qa/.scratch/issue321/before-ninemile-{light,dark}.png`,
`before-colfax-{light,dark}.png` — no target list; `35, 83D` west only.
After: `qa/.scratch/issue321/after-ninemile-{light,dark}.png` — the list
reads along Parker Rd above the Nine Mile name in both themes; figures
clear the name's ink (its west end touches the rail band's edge where
Parker meets the station, readable through the halo).
`after-colfax-{light,dark}.png` — `10, 15, 15L, 20, FF` along Colfax Ave
above the Colfax name, both themes. Spot checks for the other zoom-12
gains: `qa/.scratch/issue321/spot-*.png` and `spots-montage.png`.

## Tests

- New unit tests (test/sheets.test.mjs: homeless coverage placement and
  its glyph-missing-a-route rejection; tagged page layers) fail without
  the fix — verified by stashing scripts/lib/sheets.mjs +
  public/js/sheets/style.js: both homeless tests fail, pass with it.
  One existing layer count updated for the two new layer kinds;
  test/style-evaluate.test.mjs's missing-operator example moved from
  `has` (now implemented) to `frobnicate`.
- `node --test test/sheets.test.mjs`: 123 pass.
- `npm test`: **1515 pass, 7 fail**. The 7 (5 Live in live-map*.test.mjs,
  pages sketch + tile-zoom in pages.test.mjs) fail identically with the
  fix stashed on this checkout's rebuilt data — pre-existing here, not
  from this change (the pages pair compare the committed index/tiles
  against data rebuilt by current main in this job).

## Files changed

`scripts/lib/sheets.mjs` (homeless coverage pass, station-name clear,
tag), `public/js/sheets/style.js` (tagged layers), `public/js/evaluate.js`
(`has`), `test/sheets.test.mjs`, `test/style-evaluate.test.mjs`,
`DESIGN.md` + `docs/decision-log.md` (the rule, Principles 1/4 over 5).
Built data/tiles are not committed (CLAUDE.md Rule 2); rebuild with
`npm run build:sheets` before deploying, as usual.
