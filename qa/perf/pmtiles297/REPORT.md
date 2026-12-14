# #297 PMTiles load measurement: first vs repeat visit (PR #312)

Method (the earlier measurement's pairing, `qa/perf/return-pairs.mjs` #417):
fresh browser context per pair, 390x844 Chromium (real GPU), first visit then a
return visit **in the same context** (service worker + Cache Storage live).
Yardstick is the page's `rtd:load` mark (first drawn sheet, `sheetsready`).
Throttling: 9 Mbps down / 150 ms RTT / 4x CPU (Chris's numbers, as in
`qa/perf/load-speed-measure.mjs`). Real built tiles (15,152 loose tiles packed
into 22 PMTiles archives by `scripts/pack-tiles.mjs`). "Loose = main" is the
same build served with `?tiles=loose`, so only the tile delivery differs.
5 pairs per row. Range-capable local server: `qa/perf/serve-range.mjs`
(`qa/perf/serve.mjs` cannot answer byte ranges).

## Before/after (opening view, `rtd:load` ms, median / p90 of 5)

| Visit | PMTiles before fix | PMTiles after fix | Loose (= main) |
|---|---|---|---|
| First | 3692 / 3721 | 2217 / 2228 | 1603 / 1741 |
| Repeat | 565 / 603 | **555 / 593** | 547 / 577 |

Raw runs: first [3721,3687,3704,3690,3692] → [2205,2219,2228,2212,2217];
repeat [526,603,586,555,565] → [540,550,555,593,576]; loose first
[1603,1594,1610,1589,1741], repeat [522,563,577,547,524].
JSON: `pmtiles-4g.json`, `pmtiles-fixed-4g.json`, `loose-4g.json` (this folder).

Verdict: repeat visits are **no slower than main** after the fix (median
+8 ms, p90 +16 ms — inside run noise; unthrottled repeats were equal too).
First visits keep most of the range-caching gain but still trail loose by
~600 ms; see "Why" — that remainder is the extra `archives.json` round-trip
before any tile range can start, on this HTTP/1.1 local server.

## Why repeats were slower (and why first visits were much slower)

1. **Lost tile warm-up (main cause).** Loose opening tiles are fetched by the
   head script (index.html, `window.early`, PRs #218–#220) and handed to the
   map. PR #312 disabled that for packed tiles (`if (tiles !== 'loose') return`)
   and fetched nothing until `main.js` created the loader → `archives.json` →
   16 KiB header → directory → tiles, all serial after the modules loaded.
   First tile range started at 1591 ms (4G probe) vs 229 ms loose.
2. **Header/directory refetch per view.** Each page load created a fresh
   `PMTiles` reader per archive with its own cache, so the header+directory
   ranges were re-read on every visit (answered by the worker's range cache,
   so cheap, but still two extra serial reads before tiles — and the
   `sheets-tiles-v3` tile cache in `main.js` was only an error fallback, never
   read on the success path, so it did not help repeats).
3. **Duplicate tile reads.** The two ground sources request the same tile;
   nothing deduped concurrent reads.

The worker range cache itself (PR #312 commits `244b27d9`/`d5bf17dc`) worked:
on a repeat visit all 13 archive range reads returned 0 transfer bytes and
tiles finished in 3–12 ms. That is why repeats here measure equal to main,
not 98–178 ms slower as reported when the PR was parked — the park
measurement predates those two commits (and interleaved first-visit cost).

## The fix (this branch, on PR #312 merged with current `origin/main`)

- **Head warm-up restored for packed tiles** (index.html): fetches
  `archives.json`, each opening archive's header, its root directory and the
  opening tiles by the exact ranges the PMTiles library asks for, memoised in
  `window.__pmtilesWarmed`. Overlapping those reads with module loading moved
  the first tile range from 1591 ms → 925 ms and first `rtd:load` 3692 → 2217 ms.
- **Protocol hands warmed bytes to the map first** (`main.js` "early"):
  `window.__pmtilesEarly[path]` is returned before any new archive read, each
  consumer getting its own copy (`data.slice(0)`), as loose tiles already did.
  Missing/leaf-directory tiles are left unset so the loader resolves them.
- **Loader** (`public/js/sheets/pmtiles.js`): one shared `SharedPromiseCache`
  for all readers (one header+directory read per archive per view), a
  `FetchSource` wrapper that answers from warmed ranges, and one in-flight
  read per tile so duplicate requests share it.

## Checks

- `node --test test/pmtiles-warm.test.mjs` — fails without the fix (no
  warm-up export / no head ranges); passes with it. Updated
  `test/pmtiles-startup.test.mjs` for the new warm-up-in-both-modes behaviour.
- Full suite: 1574 pass, 0 fail, 3 skipped (`npm test`).
- Screenshots read: packed vs loose opening view and downtown z16 are
  pixel-identical (`qa/.scratch/pmtiles297/shot-*.png`, `dt-*-return.png`;
  downtown repeat `rtd:load` 608 ms both). Offline return visit draws
  (`probe-*.json` → `offline.ok`).
- Deeper zooms (z12/z14/z16 return visits): packed ≈ loose (see
  `zoom-pmtiles-fixed.json` vs `zoom-loose-4g2.json`).

## Remaining gap (recorded, not hidden)

First visit still trails loose (2217 vs 1603 ms median). Cause: packed tiles
cannot start until `archives.json` names the archives (hashed filenames), one
extra serial round-trip, and on this local HTTP/1.1 server the range reads
queue behind the 6-connection limit. Inlining the opening archives list at
build time (poster stamp) would remove that round-trip; left as follow-up
rather than expanding this fix.
