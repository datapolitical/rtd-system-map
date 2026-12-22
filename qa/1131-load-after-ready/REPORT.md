> **Correction after review (PR #1136).** The shader warm-up is kept ahead of
> ready: it compiles the map's programs for the first draw (280 ms on a fresh
> iPhone, 2026-11-26) and no WebKit-profile paired run was available to show
> that moving it costs nothing. The numbers below assume it moved, so they
> overstate the saving by its 7.1 KB. The kept version's paired measurement is
> in `docs/decisions/2026-12-21-1131-load-after-ready.md`: 2909.4 -> 2877.9 KB,
> 21 -> 17 requests, ready better on both typical and slow 4G.

# #1131: fetch loadlog.js, lang.js, startup.js and programs.json after the map is ready

The issue asked for four requests to leave the first visit's before-ready window
(about 29 KB: loadlog.js 7.3 + the lang.js it pulls 11.7 + startup.js 2.4 + the
shader warm-up's programs.json 7.3, plus a duplicate 0.2 KB maplibre-gl.css
fetch), without losing what they do. This branch moves all four. Measured on this
worktree's build with the #1128 harness (`measure.mjs`, copied here).

## The build measured

- Before: `HEAD` (`b4cc4b6`, the branch's base). After: this branch.
- `npm run dev` (wrangler pages dev, HTTP/1.1) on 8788; the serving copy is
  re-stamped by `stamp-served.mjs` so the runs take the stamped opening path.
- `public/data`, `tiles`, `vendor` and `poster` are this Mac's copy of mini's
  live build, so no rebuild was needed.
- MacBook Pro (M2 Pro, 16 GB), headless Chromium 1.55.1, 390x844 @2x, CPU 4x,
  CDP throttling. typical = DESIGN.md's Speed floor (9 Mbps / 3 Mbps / 170 ms);
  strict 4g = #587/#589 (1.6 Mbps / 750 Kbps / 150 ms). 5 runs per theme and
  profile, light and dark. Service workers blocked (a first visit registers one
  only after ready). Up to four jobs share the Mac.

## Bytes before ready

| case | page before | page after | worker before | worker after | total before | total after | requests |
|---|---|---|---|---|---|---|---|
| typical light | 776.6 KB | 755.4 KB | 7.1 KB | 0 | 783.7 KB | 755.4 KB | 21 → 17 |
| typical dark | 776.6 KB | 755.4 KB | 7.1 KB | 0 | 783.7 KB | 755.4 KB | 21 → 17 |
| strict 4g light | 776.4 KB | 755.4 KB | 7.1 KB | 0 | 783.6 KB | 755.4 KB | 20 → 17 |
| strict 4g dark | 776.5 KB | 755.4 KB | 7.1 KB | 0 | 783.6 KB | 755.4 KB | 20 → 17 |

Total: **783.6 → 755.4 KB, 28.2 KB less** (the issue's ~29 KB). The page
bytes are CDP's; programs.json is fetched in a blob worker the page session
does not see, so it is counted from the warm-up's own start/end times against
ready, at its brotli size (7,291 B; measured with curl). The duplicate
maplibre-gl.css request is gone (2 → 1 on typical, the only profile where the
disabled-link re-fetch happened). The four removals: `/js/sheets/startup.js`,
`/js/loadlog.js`, `/js/lang.js` (imported by loadlog) and the second css fetch.

## Time to ready (median of 5)

| case | ready before | ready after | map-made → ready before | after |
|---|---|---|---|---|
| typical light | 2142 ms | 2075 ms | 819 | 884 |
| typical dark | 2136 ms | 2006 ms | 805 | 815 |
| strict 4g light | 4983 ms | 4742 ms | 1804 | 1794 |
| strict 4g dark | 4968 ms | 4741 ms | 1785 | 1790 |

Every case got to ready sooner. The map-made → ready stage is within noise
of before, but the typical-light after batch held two contended runs (TBT
1410 and 588 ms; another job on the Mac), which lift its median. A paired
interleaved A/B of the shader warm-up (5 pairs, warm at page start vs warm at
ready, otherwise identical pages) settled it: stages 848, 825, 916, 817, 829
(warm early, median 829) against 831, 824, 828, 839, 829 (warm late, median
829), paired median difference **−1 ms**. So the earlier +65 ms reading from
non-interleaved batches was drift, not the warm-up.

## What still works (check-after.mjs)

- Load details: the saved run's `ready` is the `rtd:load` mark (589 ms on the
  run checked), not the import's time; the Details sheet opens and shows
  "Map ready".
- Failure path: with `/js/sheets/first.js` blocked, the line reads "The map
  couldn’t load. Reload the page to try again."; with startup.js and lang.js
  blocked as well (offline), the same advice is written by an inline fallback.
- Translations apply before any translated text shows: the failure path still
  installs lang.js first (its MutationObserver also translates the fallback).
- `qa/checks/startup.spec.mjs` (phone-light): 5 passed.

## The moves

- `public/index.html`: the boot module no longer statically imports
  `startup.js`; it is imported in the `.catch` that needs it, with an inline
  fallback line if even that cannot be fetched. loadlog is imported on
  `sheetsready` instead of on `maplibreLoaded`. The shader warm-up starts on
  `sheetsready`. maplibre-gl.css is a low-priority `rel=preload as=style` in
  the head and becomes the stylesheet at the gate (`css.rel = 'stylesheet'`),
  so it is fetched once.
- `public/js/loadlog.js`: started after ready, it reads the ready time from
  the page's `rtd:load` mark (`readyFromMark`) instead of the moment it was
  imported.
- `test/load-speed.test.mjs`, `test/loadlog.test.mjs`: the new rules, red on
  `HEAD` and green here (css preload not disabled, loadlog at sheetsready,
  startup only on the failure path, warm-up at sheetsready, ready from mark).

## Limits

- One runner, emulated CPU and network, headless Chromium: no physical phone
  and no Safari/WebKit, so the shader warm-up's original iPhone benefit (280 ms
  at first draw) is not re-measured here; the A/B only says this runner's
  map-made → ready does not move. The warm-up still runs after ready and
  compiles all 20 programs for later drawings and visits.
- The dev server is HTTP/1.1 with gzip for the big modules; the live edge is
  HTTP/2 + brotli. Bytes by type and request mix transfer; absolute totals do
  not.
- `npm run check` (the whole Playwright suite) was started against the dev
  server and stalled with no output for several minutes; it was stopped. The
  startup spec it contains was run on its own and passed.

## Files

- `measure.mjs` - the #1128 harness (requests, marks, long tasks, captures),
  with `window.warmed` added.
- `stamp-served.mjs` - re-stamps the serving copy so the runs match a live
  first visit.
- `analyze-1131.mjs` - the tables above.
- `css-variant.mjs` - the one-fetch check for the css loading variants.
- `check-after.mjs` - load details, the failure path, the offline fallback.
- `before-*.json`, `after-*.json`, `ab-early-*.json`, `ab-late-*.json`,
  `recheck-before-typical-light.json`, `isolate-warm-early-typical-light.json` -
  every run.
- `before-shots/`, `after-shots/` - the r1 390x844 capture of each case, light
  and dark (r2-r5 were read for stability and left out to keep the commit small;
  every run's JSON still names its capture).
