# Issue #589 fix: module graph before early tiles/glyphs/font on first visit

Fix + evidence. Raw numbers: `before-raw.json` (unfixed), `after-raw.json` /
`after2-raw.json` (two rejected variants, below), `after3-raw.json` (shipped
variant). Harness: `qa/589-measure/measure.mjs` (from PR #707,
`origin/mini/589-measure`, committed unchanged) over `qa/perf/serve-range.mjs`
(206 ranges, as production). Screenshots: `shots-before/`, `shots-after3/`
(rep1 + rep3 per profile/theme, at `rtd:load`; light/dark rep1s read
directly and pixel-compared).

## What was measured

- **Code:** branch `mac/589-fix-1214` from `a837f1d0`. `scripts/job-prepare.sh`
  reused the copied build. The copied build's PMTiles hashes did not match the
  committed `public/index.html` stamps (poster stamps point at the live build's
  archives), so stamps (`data-early`/`data-ranges`/`data-archives`) were
  restamped locally from the on-disk archives for measurement only (same
  approach as PR #707's job; `poster-build.mjs` recording degrades to empty
  stamps on mismatched copies). Committed `index.html` keeps the production
  stamps — only the code hunks of this fix are in the diff.
- **Profile:** 390×844, Chromium, `isMobile`, deviceScaleFactor 2, CPU 4×,
  Metal GPU via `qa/perf/browser-args.mjs`, light + dark, cold first visit in
  a fresh context (service worker allowed, measured visit uncontrolled).
  5 reps per theme per profile. `typical` = DESIGN.md Quality floor
  (9 Mbps/170 ms); `fast4g` = 1.6 Mbps/150 ms (the `qa/loadspeed-1214` and
  PR #707 fast profile). Local server on the assigned port (8788); `npm run
  dev` site mode currently crashes on main (`scripts/dev.mjs:12` TDZ on
  `root`, pre-existing — reported, not fixed here), so the site was served by
  the harness's range server and, for a sanity check, wrangler directly on
  8788; `npm run dev:live` ran on 8789. All servers stopped by exact PID
  (dev 36259, site 36915; harness kills its own range server).
- **404s in every run** (`/deploy-manifest.json`, `/faults`, ×3/run) are
  local artifacts: `serve-range.mjs` has no SPA fallback where production
  (Pages/`_redirects`) answers. They occur identically before and after.

## The fix (public/index.html only, plus tests)

1. `window.maplibreLoaded` gate in the head (PerformanceObserver on the
   maplibre-gl.mjs resource + 8 s timeout fallback; same pattern as #587's
   branch, which measured priority hints alone do not move a throttled pipe).
2. Glyph early fetches, opening-tile fetches and the UI font start at the
   gate, still before first use (main.js `readEarly` falls back to fetching
   glyphs/tiles itself if ever asked earlier). Glyph fetches are
   `priority: 'low'`; tile ranges fetch at normal priority.
3. Font preload link removed; chrome is in the phone's font until the gate
   adds `html.fonts-ready` (the same transient as before, when the font
   swapped in on arrival). `programs.json` warm-up fetch is `low` priority.
4. `maplibre-gl.mjs` is the first modulepreload, with `fetchpriority="high"`
   on maplibre/main.js/style.js (on HTTP/2 production these take streams
   first; not measurable under the local HTTP/1.1 range server).
   Unchanged: css (media=print deferred), meta/sheets preloads, loadlog —
   the #589 scope is tiles/glyphs/font; #587's branch gates the rest.

### Variants measured (medians, Δ vs local before)

| Variant | Typical main | Typical load | Fast main | Fast load |
|---|---|---|---|---|
| v1 gate all, tiles low priority (`after-raw.json`) | +25/+29 ms | **+267/+289 ms (regress)** | −1,695/−1,693 ms | −737/−719 ms |
| v2 tiles ungated, low hints (`after2-raw.json`) | +14/+15 ms | +8/+31 ms | −586/−582 ms | −360/−353 ms |
| **v3 shipped: gate all, tiles normal priority (`after3-raw.json`)** | +22/+18 ms | **−93/−24 ms** | **−1,710/−1,700 ms** | **−681/−651 ms** |

v1's low-priority tiles landed back on the ready path at typical 4G
(tiles last-end 2,386 ms); at normal priority they finish at 1,915 ms —
the same as unfixed — while still not competing with the module graph
before the gate.

## Results (shipped v3, medians of 5)

### Times, ms — local before → after (Δ)

| Case | FCP | `rtd:main` | `rtd:map-made` | Sheet drawn (`rtd:load`) | TBT |
|---|---|---|---|---|---|
| Typical, light | 336 → 252 (−84) | 755 → 777 (+22) | 1,613 → 1,537 (−76) | **2,198 → 2,105 (−93)** | 89 → 73 |
| Typical, dark | 332 → 248 (−84) | 755 → 773 (+18) | 1,606 → 1,543 (−63) | **2,156 → 2,132 (−24)** | 103 → 78 |
| Fast 4G, light | 356 → 268 (−88) | 4,425 → 2,715 (**−1,710**) | 5,148 → 4,461 (−687) | **5,675 → 4,994 (−681)** | 137 → 71 |
| Fast 4G, dark | 356 → 280 (−76) | 4,422 → 2,722 (−1,700) | 5,147 → 4,470 (−677) | **5,645 → 4,994 (−651)** | 147 → 63 |

Bytes to ready unchanged (817 KB vs 817 KB, 40 requests). Early fetches
now start at the gate: glyphs finish 1,740 ms typical / 3,522 ms fast
(before `rtd:load` in both, margin ≥365 ms typical, ≥1.4 s fast); the
font finishes 985 / 3,649 ms. At typical 4G `rtd:main` is +18–22 ms
(≈3%, tight spreads) — the module graph gains nothing measurable at
9 Mbps, as PR #707 predicted; the win there is `map-made` and ready
(−63–93 ms) and FCP (−84 ms).

### Vs the PR #707 baseline (`qa/589-measure` on `4a6beef6`)

| Metric (median) | PR #707 typical | This job, after (typical) | PR #707 fast | This job, after (fast) |
|---|---|---|---|---|
| `rtd:main` | 746/747 ms | 777/773 ms (+30) | 3,642/3,644 ms | 2,715/2,722 ms (−927) |
| `rtd:load` | 2,989/2,997 ms | 2,105/2,132 ms (−880) | 5,826/5,831 ms | 4,994/4,994 ms (−832) |

Caveat (honest comparison): PR #707's build had no direct sheet ranges
(sheet tiles arrived via the post-map discovery chain, last-end ≈ ready),
so its `rtd:load` baseline is inflated vs a correctly stamped build; the
local before/after above (same stamped build) is the clean comparison.
At typical 4G, ready is still over DESIGN's 2 s Speed line (2,105 ms) —
PR #707 showed the overage is the post-`map-made` chain + eval, not
contention; this fix was never going to close it alone.

### Vs the issue's Done-when (Fast 4G, `qa/loadspeed-1214` live baseline)

Live `rtd:main` 4,537/4,543 ms → after 2,715/2,722 ms (**−1.82 s**, ≥1 s
required ✓); ready 5,854/5,877 ms → 4,994 ms (no regression ✓), on this
local harness (gzip/loopback vs brotli/CDN — stage split is the finding,
per PR #707's limits).

## Principles (docs/principles.md, quoted)

> 1. **Nothing a rider acts on is wrong:** which line, which station, how
>    often, where it goes. A drawing may be tidied; a fact may not.

> 2. **It is a pleasure to use, and everything can be read.** Second only to
>    the facts (Chris, 2026-12-12: "UX is the most important thing other than
>    it being informationally accurate"). Every pan, zoom and tap answers at
>    once and stays smooth on a mid-range phone; whatever a rider pans or zooms
>    to is already drawn; nothing makes them wait, hunt or tap twice.

Principle 1 held: rep1 screenshots before vs after are **byte-identical
in all four profile/theme combinations — 0 of 1,316,640 pixels differ**
(light/dark, typical/fast read and compared directly; each shows the
complete opening sheet: rail corridors, Union Station letters, station
and street labels, basemap, controls). No fetch moved past its first
use. Principle 2 is what improved (Fast main −1.7 s; typical ready
−24…−93 ms with no metric regressing beyond +22 ms noise-level main).
Variants that traded ready for main (v1 typical +267 ms) were rejected
for that reason.

## Tests

`node --test test/load-speed.test.mjs test/pages.test.mjs` — 22 pass
(new #589 ordering test fails on the pre-fix page; `pages.test.mjs`
glyph-list reader updated to the gated loop's shape, same invariant).

## Limits

- One runner (Apple M2 Pro, Metal GPU), CDP-emulated network/CPU,
  HTTP/1.1+gzip local server vs production HTTP/2+brotli (fetchpriority
  benefit there is expected, unmeasured here). Absolute numbers differ
  on a real phone; the before/after stage split is the finding.
- Glyph margin at typical (365 ms before ready) is the thinnest new
  margin; if sheet tiles or glyphs grow, `readEarly`'s fallback keeps
  correctness at a serial fetch. Return visits (service worker) were
  not re-measured for this change; the gate resolves from SW-served
  resource timing the same way.
- `scripts/dev.mjs` site mode TDZ crash found while serving (on main,
  untouched here): `npm run dev` fails before starting; `dev:live`
  works. Worth a one-line fix in its own change.
