# Badge Contrast Fix Report

## Summary
Fixed 15 steady `colour-ground` screen-check faults where rail line letter badges fell under 3:1 contrast against water and bus hall backgrounds (WCAG 1.4.11 non-text contrast).

## Root Cause
Non-cased rail lines (which don't have a darker casing color in the light theme) used the theme's ground color as their badge rim. This ground color didn't contrast 3:1 against water (`#d3e1ec` light, `#15202f` dark) or hall (`#dcd8cf` light, `#243147` dark) backgrounds.

## Fix
Added a computed `badgeRim` color to each theme's palette that is derived from the ground color but adjusted to meet 3:1 contrast against both water and hall:
- **Light theme**: `darkenTo(ground, hall, 3)` → `#7b7a76` (a medium gray)
- **Dark theme**: `lightenTo(ground, hall, 3)` → `#737b86` (a muted blue-gray)

The `badgeRim` function in `sheetStyle` now uses `c.badgeRim` instead of `c.ground` for non-cased lines.

## Contrast Measurements

### Light Theme
| Badge | Background | Before (ground) | After (badgeRim) | Pass? |
|-------|------------|-----------------|------------------|-------|
| B, W, R | water `#d3e1ec` | 1.20:1 | **3.22:1** | ✓ |
| A, B, G, C, W, R | hall `#dcd8cf` | 1.28:1 | **3.02:1** | ✓ |

### Dark Theme
| Badge | Background | Before (ground) | After (badgeRim) | Pass? |
|-------|------------|-----------------|------------------|-------|
| B, E, T | hall `#243147` | 1.41:1 | **3.06:1** | ✓ |
| (all) | water `#15202f` | 1.13:1 | **3.83:1** | ✓ |

## Visual Verification
Screenshots captured at flagged zooms:
- `before-badge-B-water-light.png` / `badge-B-water-light.png` — B badge over water (light, z12)
- `before-badge-R-water-light.png` / `badge-R-water-light.png` — R badge over water (light, z12)
- `before-badge-B-hall-light.png` / `badge-B-hall-light.png` — B badge over hall (light, z14)
- `before-badge-T-hall-dark.png` / `badge-T-hall-dark.png` — T badge over hall (dark, z14)
- `before-badge-B-hall-dark.png` / `badge-B-hall-dark.png` — B badge over hall (dark, z14)

## Files Changed
- `public/js/sheets/style.js` — Added `badgeRim` palette computation and updated `badgeRim` function
- `test/letter-badges.test.mjs` — Updated tests to expect `badgeRim` instead of `ground` for non-cased lines

## Principle 5 (Calm)
The rim is subtle — a thin 1.5px outline in a muted tone derived from the theme's ground color. It doesn't introduce new hues or strong contrast; it merely ensures the badge edge is legible against water and hall backgrounds.