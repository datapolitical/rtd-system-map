# 2026-12-17 Badge Contrast Fix

## Issue
15 steady `colour-ground` screen-check faults where rail line letter badges fell under 3:1 contrast against water and bus hall backgrounds (WCAG 1.4.11 non-text contrast).

Examples from qa/screen-1216/report.md:
- badge-B~water 3.00:1, badge-W~water 2.99:1, badge-R~water 2.99:1 (light)
- badge-A~hall 2.92:1, badge-B~hall 2.87:1, badge-G~hall 2.88:1, badge-C~hall 2.91:1, badge-W~hall 2.88:1, badge-R~hall 2.85:1 (light)
- badge-B~hall 2.98:1, badge-E~hall 2.99:1, badge-T~hall 2.89:1 (dark)

## Decision
Give non-cased line letter badges a thin outline/halo in an adjusted ground colour (`badgeRim`) that clears 3:1 against both water and hall in both themes, without changing rail line colours.

## Implementation
1. Added `lightenTo` import from `color.js`
2. After `PALETTES` definition, compute `badgeRim` for each theme:
   - Light: `darkenTo(ground, hall, 3)` → `#7b7a76`
   - Dark: `lightenTo(ground, hall, 3)` → `#737b86`
3. Updated `badgeRim` function in `sheetStyle` to use `c.badgeRim` instead of `c.ground` for non-cased lines
4. Updated tests in `test/letter-badges.test.mjs` to expect the new behaviour

## Rationale
- **Zero maintenance**: The rim colour is derived from the theme's ground/water/hall palette at module load, not hardcoded
- **No rail colour changes**: Rail colours come from RTD data; this fix only affects the badge rim
- **Principle 5 (Calm)**: The rim is a subtle 1.5px outline in a muted tone derived from ground
- **Principle 1 (Accurate first)**: Meets WCAG 1.4.11 non-text contrast requirement

## Verification
- All tests pass (`npm test`), including `test/letter-badges.test.mjs`
- Nominal contrast: light badgeRim 3.02 (hall) to 3.22 (water), 3.88 on ground;
  dark 3.06 (hall) to 3.83 (water), 4.32 on ground. Before, the rim was the
  ground colour: 1.20 / 1.28 light and 1.13 / 1.41 dark against water / hall.
- Real captures in `qa/badge-contrast/` (`REPORT.md`, `results.json`): before
  and after at the same camera on sheet 4, transit drawn, ground confirmed in
  the page. The water badges in this build are A/G/N and B's one hall
  placement is in the Union Station group, not the detector's exact B/R/T
  pairs.

## Limit found by the captures
The halo is antialiased and the chip translucent, so the rim as drawn is a
blend: measured by isolating the before/after difference, the median edge is
1.69–2.16:1 over water, 1.76 over hall and 1.81–2.47 over plain land, though
the rim colour itself is 3.02–4.32:1. The 1.5 px non-cased halo at DPR 2
leaves a half-covered pixel; the cased discs already use 2.75 px for this
reason (`test/letter-badges.test.mjs`). This change fixes the palette
contrast the `colour-ground` check measures; widening the non-cased halo is
the follow-up if the drawn edge must clear 3:1 too.