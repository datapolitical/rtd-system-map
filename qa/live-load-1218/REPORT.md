# Live site first-visit load, 2026-12-18

Measurement only — no site code changed. This job measured the **live site**
(read from `RTD_SITE_URL`; the URL is deliberately not written here) from this
Mac, cold first visit, on the real GPU.

## What was measured

- **Site:** the live deployment. Its own `/deploy-manifest.json` reported
  commit `ff890e2e0843038c07009f8e8d02c04da952d8c7`, branch `main`, built
  2026-12-18T10:56:50Z, deployed 2026-12-18T11:17:57Z (re-read at the start and
  the commit matches this worktree's base).
- **Machine:** MacBook Pro (Mac14,9, Apple M2 Pro, 16 GB), macOS 26.5,
  headless Chromium 1.55.1 (Playwright), real GPU via
  `qa/perf/browser-args.mjs`: `--use-angle=metal --ignore-gpu-blocklist
  --enable-gpu-rasterization`. The harness reported
  `ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)`.
- **Profile:** 390×844, `deviceScaleFactor` 2, mobile + touch, Chromium, CPU
  throttled 4×, light and dark via `colorScheme`.
- **Network (CDP emulation, applied before navigation):**
  - **strict 4G** — the harness's `fast4g`: 1.6 Mbps down, 750 Kbps up, 150 ms
    RTT (DevTools/Lighthouse "Fast 4G", the profile of #587/#589 and
    `qa/loadspeed-1214`).
  - **typical 4G** — the harness's `typical`: 9 Mbps down, 3 Mbps up, 170 ms
    RTT (DESIGN.md Quality floor "Speed", network only; CPU stays 4×).
- **Cases:** 5 runs each, light and dark, per profile (20 runs total). Each run
  is a **fresh browser context** (the context is the cache: empty HTTP cache) and
  the visit is a **cold first visit with no service worker**.
- **Harness:** `qa/589-measure/measure.mjs`, copied to
  `qa/live-load-1218/measure.mjs` with exactly one line added to
  `browser.newContext`: `serviceWorkers: 'block'` (the stock harness allows the
  worker; this job's brief requires none). `qa/589-measure/` is untouched.
  Command:
  `node qa/live-load-1218/measure.mjs --url <RTD_SITE_URL> --reps 5 --themes light,dark --profiles fast4g,typical --out qa/live-load-1218/raw.json --shots qa/live-load-1218/shots`
  (run in the background, log `qa/live-load-1218/run.log`, script exit code
  `EXIT=0` recorded at the end of the log).
- **Marks** are the page's own Performance entries: `rtd:main` = main module
  running, `rtd:map-made` = MapLibre map created, **`rtd:load` = opening sheet
  drawn (`sheetsready`)** = "ready", `rtd:idle` = map idle. FCP is the poster's
  sketch. TTFB is navigation `responseStart`. Bytes are CDP Network
  `encodedDataLength` cut at `rtd:load`. TBT = long tasks over 50 ms between FCP
  and ready.

## Results (median, with min–max over the 5 runs)

### Times, ms

| Case | TTFB | FCP | `rtd:main` | `rtd:map-made` | **`rtd:load` (ready)** | `rtd:idle` |
|---|---|---|---|---|---|---|
| Strict 4G, light | 83 (78–103) | 292 (288–408) | 2,041 (2,025–2,138) | 2,901 (2,894–2,970) | **4,424 (4,392–4,467)** | 4,499 (4,468–4,543) |
| Strict 4G, dark | 85 (73–88) | 300 (292–300) | 2,033 (2,023–2,042) | 2,899 (2,863–2,921) | **4,419 (4,355–4,426)** | 4,492 (4,429–4,501) |
| Typical 4G, light | 89 (79–107) | 300 (292–304) | 740 (737–753) | 1,183 (1,173–1,195) | **2,174 (2,166–2,216)** | 2,248 (2,238–2,288) |
| Typical 4G, dark | 88 (76–378) | 296 (268–560) | 747 (735–1,041) | 1,184 (1,175–1,486) | **2,181 (2,158–2,497)** | 2,250 (2,238–2,569) |

Stage split (medians, ms):

| Case | FCP → `rtd:main` | `rtd:main` → `rtd:map-made` | `rtd:map-made` → `rtd:load` | `rtd:load` → `rtd:idle` |
|---|---:|---:|---:|---:|
| Strict 4G, light | 1,749 | 860 | 1,523 | 75 |
| Strict 4G, dark | 1,733 | 866 | 1,520 | 73 |
| Typical 4G, light | 440 | 443 | 991 | 74 |
| Typical 4G, dark | 451 | 437 | 997 | 69 |

TTFB here is the real edge (83–89 ms median), not loopback.

### Bytes and requests to ready (encoded, as transferred)

| Case | Total | Document | Modules | Style | Data | Tiles | Glyphs | Font | Other | Requests |
|---|---|---|---|---|---|---|---|---|---|---|
| All four | 642.6–643.1 KB | 26.4 KB ×1 | 334.9–344.4 KB ×13 | 9.8 KB ×0–1 | 23.7 KB ×2 | 163.7 KB ×8 | 45.6 KB ×3 | 39 KB ×1 | 0 KB ×1 | 29–30 |

Identical across themes and network profiles (the waterfall is the same; only
durations differ). The modules range is not a real difference: `/vendor/maplibre-gl.css`
is counted under `style` when the parser fetches it and under `modules` when a
script initiates a second fetch of it; the per-case total is stable at ~643 KB
(642.8 strict 4G, 643.1 typical 4G). The `other` request is the Cloudflare RUM
beacon (`/cdn-cgi/rum`, 0 KB).

### Console errors

**None.** All 20 runs recorded zero `pageerror` and zero `console` error
entries.

## Light vs dark

No gap exceeds 500 ms, so there is nothing to explain: median `rtd:main`
differs by 8 ms at strict 4G (2,041 vs 2,033) and 7 ms at typical 4G (740 vs
747); median ready differs by 5 ms (4,424 vs 4,419) and 7 ms (2,174 vs 2,181).
The request mix and bytes are the same in both themes.

The one outlying run is typical-4G dark rep2 (`rtd:main` 1,041, ready 2,497):
its TTFB was 378 ms and FCP 560 ms against ~88/296 medians, i.e. the whole
navigation was delayed, consistent with the Mac being shared by another job at
that moment rather than with anything theme-specific. Its neighbours in the
same theme are 735–748 ms `rtd:main`.

## Comparison with the #587 baseline

`qa/587-bundle/REPORT.md` (strict 4G, same 390×844 / CPU 4× / 1.6 Mbps /
150 ms, service workers blocked, local gzip HTTP/1.1 server) recorded, after
the first-frame bundle fix: **`rtd:main` 2,184 ms light / 2,186 ms dark, ready
4,196 / 4,203 ms** (the "4.2 s" baseline). This live measurement:

| Metric (median) | #587 baseline | Live, today | Δ |
|---|---:|---:|---:|
| `rtd:main` | 2,184 / 2,186 ms | 2,041 / 2,033 ms | **−143 / −153 ms** |
| `rtd:load` (ready) | 4,196 / 4,203 ms | 4,424 / 4,419 ms | **+228 / +216 ms** |
| `rtd:main` → ready | 2,012 / 2,017 ms | 2,383 / 2,386 ms | +371 / +369 ms |

Reading: the strict-4G `rtd:main` target (2.5 s) is cleared with ~0.46 s of
margin and is ~0.15 s better than the #587 baseline, but ready is ~0.22 s
later. The difference is entirely after `rtd:main` (map creation plus the
sheet-tile chain; this run measures 1.52 s from `rtd:map-made` to ready, and
#587 has no `rtd:map-made` mark to split it further). It is not a like-for-like
regression: #587 ran a local range server over gzip/HTTP/1.1 with 3 ms TTFB,
while this is the live Cloudflare edge (HTTP/2/3, brotli, ~85 ms TTFB) on a
newer build, and five-run medians at this profile move by tens of ms. The
#587 report's 363 KB / 4 requests is "before `rtd:main`"; the 643 KB / 29–30
requests here is "to ready", so the byte figures use different cutoffs and are
not directly comparable.

Against DESIGN.md's Speed line (usable map under 2 s over typical 4G): typical
4G ready is 2,174 / 2,181 ms, ~0.17–0.18 s over.

## Limits

- One runner, headless Chromium, real Metal GPU, but CPU and network are
  emulated (4× CPU, CDP throttling). Per `docs/evaluation.md`, emulation does
  not establish physical-phone performance; the absolute numbers will differ
  on a mid-range phone.
- Up to four jobs can share this Mac; the typical-4G dark outlier above is the
  visible sign of that. Medians and spreads are reported rather than single
  values for that reason.
- The service worker was blocked (one line beyond the stock #589 harness), as
  this job's brief requires; a real first visit registers it mid-load.
- Bytes to ready are the live edge's encoded sizes at the time of the run;
  the deploy manifest is fetched after ready and is not counted.
- Screenshots of the opening sheet at ready are in `qa/live-load-1218/shots/`
  (20 PNGs), and full waterfalls/marks/long tasks for all runs are in
  `qa/live-load-1218/raw.json`; per the brief only this report is committed.
