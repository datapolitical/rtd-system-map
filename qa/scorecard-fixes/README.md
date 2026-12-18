# Scorecard-fix captures (2026-12-18)

Before/after phone captures for the fixes from `qa/scorecard-1218/scorecard.md`.
The before pictures are the scorecard's own, taken of the live site on
2026-12-18 (`qa/scorecard-1218/shots/` and `crops/`). The after pictures here
are from `after/`, taken in mac-job 1967 from this branch, 390x844 Chromium
(iPhone 14 profile), light and dark, on the same cameras:

| id | camera |
|---|---|
| regional | z9, 39.74 / -104.99 |
| brighton | z11, 39.784871 / -104.96828 |
| downtown | z12, 39.7529 / -105.0002 |
| live | z12, 39.749 / -104.995, Live on |

Every capture asserts that rendered transit features are greater than zero;
the counts are in `after/manifest.json`.

## What the after pictures show

- **#921 bus numbers:** the route-number ink is now the full `number` colour
  (8.61:1 light, 12.16:1 dark against the ground), not the half-faded
  crossfade ink the scorecard measured at 3.73:1 / 3.88:1.
- **#925 N and W at z9:** both now carry a line chip at their far ends
  (`regional-light.png`, `regional-dark.png`).
- **#926 name under chrome:** 48th Ave / Brighton Blvd is set below the
  search bar and mode pill, not cut by them (`downtown-light.png`).

## Limits

- The run's before/after swap missed `public/js/sheets/first.js`, the bundle
  the page actually loads, so its before set is identical to its after set and
  is not committed. The scorecard's live captures are the before evidence.
- Live vehicles did not load in the local server (no Live relay), so
  `live-*.png` show the map with the "positions aren't loading" note; the
  Live badge pile (#920) is checked on the deployed site.
- `run.sh` recuts the sheets and tiles first, so a cached build cannot draw a
  blank band.
