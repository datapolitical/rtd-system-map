# Issue #313 verification — future Downtown Loop–Peoria light rail

> **2026-12-16 refresh:** see [REPORT-2026-12-16.md](REPORT-2026-12-16.md)
> (files prefixed `2026-12-16-`). Conclusion unchanged: still no published
> Downtown Loop–Peoria / H service in RTD's final January 2027 changes or
> the live GTFS feed (same SHA-256), nothing to draw, keep-or-close is
> Chris's call.
>
> **2026-12-15 refresh:** see [REPORT-2026-12-15.md](REPORT-2026-12-15.md)
> (files prefixed `2026-12-15-`). Conclusion unchanged: still no published
> Downtown Loop–Peoria / H service in RTD's final January 2027 changes or
> the live GTFS feed (same SHA-256), nothing to draw, keep-or-close is
> Chris's call. The 2026-12-14 text below is the prior checkpoint.

Date: 2026-12-14. Branch: `jobs/881`. Verification only: no production code
or map data was changed, and no build was run. The current data is the
2026-12-12 live build already in `public/data/`.

Issue: <https://github.com/datapolitical/rtd-system-map/issues/313>

## Answer

**No direct Downtown Loop–Peoria light rail service is in RTD's final
published January 2027 service or in the current GTFS feed, so there is
nothing to draw yet.** The current map is accurate for the service in
effect and should not be changed to show a future service RTD has not
published.

This is a tracking result, not a "fixed" one: RTD has not published a date,
route, alignment or schedule for the reported future service. Keep the
issue open for the next service change or the reopening of the downtown
loop.

## What was checked

### Official RTD sources

| Source | Result |
|---|---|
| [Final January 2027 Service Changes](https://www.rtd-denver.com/service-changes/final-january-27-service-changes) | Effective **Sunday, January 3, 2027**. Rail items: minor schedule changes to C, E, R and W; extra N trips; **T discontinued**; no H restoration and no Downtown Loop–Peoria item. R is listed as **RidgeGate Parkway – Peoria**. |
| [RTD news release, 2026-12-10](https://www.rtd-denver.com/community/news/2026/rtd-service-changes-take-effect-jan-3) | "The Temporary T Line ... will be discontinued. The L Line will remain suspended through the completion of the Downtown Rail Reconstruction Project." The construction phase is "anticipated to conclude in spring 2027." No H or Loop–Peoria service. |
| [Rail Project FAQs](https://www.rtd-denver.com/railproject/faqs) | During construction the **H Line is suspended**, the D Line is suspended, and the L Line is suspended. R is extended to RidgeGate Parkway; T is temporary. No direct Loop–Peoria service. |

No official RTD source found that publishes an H extension to Peoria, an
H return to the downtown loop, or a direct Loop–Peoria train.

### GTFS evidence

Downloaded the live feed from
`https://www.rtd-denver.com/files/gtfs/google_transit.zip` and parsed it with
the repo's own `scripts/lib/gtfs.mjs`. Fingerprints match
`public/data/meta.json`:

- version `Sep26-37484-25-26-20261211-135420`
- SHA-256 `f10f761ad8f7a073a6820f6e61b344221c62c181257f9f084c62d2489bcdfab3`
- service range `20260927`–`20270327`

Results (see `gtfs-inspection.txt` and `loop-peoria-rail-check.txt`):

- **No H route exists in `routes.txt` at all.**
- **R** is `107R`, "RidgeGate Parkway Station to Peoria Station", with
  124 trips on 2026-12-14, 112 on 2027-01-03 and 128 on 2027-01-04.
- **T** is `101T`, with 121 trips on 2026-12-14, and **0 trips on
  2027-01-03 and 2027-01-04**.
- **No light-rail route serves the four downtown-loop station platforms**
  (`16th Street / California`, `16th Street / Stout`, `18th St /
  California`, `18th St / Stout`) on 2026-12-14 or after January 3, 2027.
  Only the 16th Street FreeRide bus serves the 16th Street platforms; the
  other loop-street stops are served by buses, not rail.
- **Only R serves Peoria Station** among light-rail routes. The A Line
  (commuter rail, not light rail) also calls at Peoria, but it runs to
  Union Station and does not enter the downtown loop.

### Test suite

`npm test` after restoring the gitignored `public/vendor/` copies with
`node scripts/vendor.mjs`: **1731 tests, 1731 pass, 0 fail**. The first run
had two `pmtiles` test failures only because `public/vendor/pmtiles.mjs`
was absent from this checkout; the run above is clean. No production file
was changed by `vendor.mjs`.

### Current map data and visual checks

`public/data/meta.json` built `2026-12-12T20:18:04.038Z` with weekday
2026-12-14. Its rail routes are A, B, C, E, G, N, R, T, W; there is no H.
`stations.geojson` lists `Peoria Station` with lines `A R`, and the four
loop stations with no lines. That matches the feed today.

Visual checks on the local 2026-12-12 build (Chromium, 390×844, DSF 2,
light and dark), read at full size:

- `central-overview-z10.5-{light,dark}.png`: R's yellow-green line ends at
  Peoria; A passes through Peoria and goes to Union Station; no rail line
  enters the downtown loop. The loop is empty of rail.
- `peoria-{light,dark}.png`: A and R at Peoria; no H.
- `downtown-loop-{light,dark}.png`: no active rail line through the loop;
  only street/bus network.

The map therefore does not claim a direct Loop–Peoria service.

## Why no map change is needed

The map derives its representative dates from the schedule in effect when
the data is built (`scripts/lib/gtfs.mjs`, `representativeDates`). The
current December build correctly shows R and the temporary T, and no H.
When the data is rebuilt on or after January 3, 2027, `representativeDates`
selects 2027-01-04 (weekday), 2027-01-09 (Saturday) and 2027-01-03
(Sunday), and T disappears automatically. Verified with the current code:
the January 4 representative weekday keeps R and drops T; H is absent.

No code change is needed for either the January change or a future H
restoration: if RTD publishes an H route or a Loop–Peoria service in GTFS
and its ArcGIS layers, the normal `npm run build:data` will carry it.

## Remaining uncertainty

- RTD has not published any proposed or final direct Downtown
  Loop–Peoria light-rail service, nor a date for one.
- "Spring 2027" is an anticipated construction completion, not a service
  date. The next scheduled service change after January is May/June 2027.
  H restoration or a Peoria connection would need to appear in a later
  final service change and in GTFS.
- Whether to keep #313 open as a future watch or close it as not planned is
  a product decision for Chris. Recommendation: keep it open until the
  downtown loop reopens or a later final service change publishes the
  service.

## Files in this folder

- `REPORT.md` — this report
- `central-overview-z10.5-{light,dark}.png` — central network overview
- `peoria-{light,dark}.png` — Peoria terminal close-up
- `downtown-loop-{light,dark}.png` — downtown loop close-up
- `gtfs-inspection.txt` — route/trip counts and route endpoints for
  2026-12-14, 2027-01-02, 2027-01-03 and 2027-01-04
- `loop-peoria-rail-check.txt` — loop/Peoria service check by route mode
