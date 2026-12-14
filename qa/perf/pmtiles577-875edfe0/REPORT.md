# #297 PMTiles measurement: PR #577 head 875edfe0 (exact-range stamp)

Measured on branch `mac/577-measure2` at commit
`875edfe0f46f0c87955f18b1748fcd1670424191`, with the existing harness only.
No production code was edited; nothing was pushed. Method is the one in
[`qa/perf/pmtiles297/REPORT.md`](../pmtiles297/REPORT.md) and the job-713 run
([`pmtiles577-f7509122/REPORT.md`](../pmtiles577-f7509122/REPORT.md)): fresh
browser context per pair, 390x844 Chromium (DSF 2, mobile, light), first
visit then a return visit in the same context (service worker + Cache
Storage live); yardstick is the page's `rtd:load` mark. Throttling `NET=4g`
(9 Mbps down / 150 ms RTT) + `CPU=4`, linger 2000 ms. Range-capable server
`qa/perf/serve-range.mjs` on the assigned port 8788. 5 pairs per series, two
harness series (packed, loose) giving four medians, plus one probe run and
three screenshots.

Data: `npm run build:data` on fresh RTD data packed 15,516 tiles into 24
PMTiles archives. `build:data` removes loose tiles (`pack-tiles
--remove-loose`), so the loose yardstick was restored same-build by
re-running `node scripts/tiles.mjs` (build artifacts only; the packed
archives and `archives.json` are the `build:data` ones, 24 entries). The
poster stamp was taken with the primary route: `node scripts/poster.mjs
http://127.0.0.1:8788/` against serve-range. (The `poster-build` inside
`build:data` had stamped `data-early="{}"` and `data-ranges="{}"` over its
non-range server; the serve-range run recorded `data-early=
{"ground":10,"sheet-1":10}`, 13 GL programs, a `data-archives` equal to the
built `archives.json` — 24 entries — and the exact ranges below.) Build
artifacts (`public/index.html` stamp, `public/og.png`, icons) were left
uncommitted per the job brief; only this measurement folder is committed.

## Stamp check (`data-ranges`)

`public/index.html` `data-ranges` is non-empty: **27 entries**, every one
`[file, start, end, compression]` with integers and `start <= end`
(15 in `ground-overview-5bf22d7553b4.pmtiles`, 12 in
`sheet-1-overview-d65b271c44c4.pmtiles`; all compression 2 = gzip).

Correctness, for 3 stamped paths: fetched the stamped range from the
archive over HTTP (206 from serve-range), gunzipped (compression 2), and
compared byte-for-byte against the loose tile `scripts/tiles.mjs` produced
for the same path. All three are byte-equal (range bytes start `1f 8b`):

| Path | Archive range | Range bytes | Decompressed | Loose | Equal |
|---|---|---|---|---|---|
| `/tiles/ground/10/212/387.pbf` | `ground-overview-…`, 1299017–1309926 | 10,910 | 14,128 | 14,128 | yes |
| `/tiles/ground/10/215/388.pbf` | `ground-overview-…`, 1272168–1273147 | 980 | 1,184 | 1,184 | yes |
| `/tiles/sheet-1/10/214/389.pbf` | `sheet-1-overview-…`, 286049–299305 | 13,257 | 27,748 | 27,748 | yes |

So the stamp is right: the ranges name exactly the gzipped tile bytes the
loose build writes.

## Tests

`node --test test/pmtiles-warm.test.mjs test/pmtiles-startup.test.mjs` —
**9 pass, 0 fail**.

## Results (opening view, `rtd:load` ms, median / p90 of 5)

| Visit | Packed (this build) | Loose `?tiles=loose` (same build) |
|---|---|---|
| First | **1927 / 2013** | 1783 / 1801 |
| Repeat | **770 / 815** | 686 / 764 |

Raw arrays: packed first [1927, 1996, 1902, 1921, 2013], repeat
[814, 815, 753, 770, 760]; loose first [1774, 1783, 1774, 1785, 1801],
repeat [685, 681, 764, 686, 690]. JSON: `packed-4g.json`, `loose-4g.json`
(this folder). Return visits SW-controlled 5/5 in both series; packed
visits made 12 `.pmtiles` range requests and 0 loose requests in every
visit; loose visits made 12 loose tile requests and 0 `.pmtiles`.

Done-when from the brief (within-run comparison):

- **Packed first ≤ loose first: NOT met.** 1927 vs 1783 ms median
  (+144 ms; +8%). For context: job 713 (head f7509122, packed-stamp only)
  measured packed first 2111 vs loose 1806 (+305 ms) on this machine class,
  so the exact-range stamp has narrowed the first-visit gap by about half;
  loose itself measured a little slower this run (1783 vs 1806 is within
  run-to-run noise on a shared Mac). The remaining gap is the serial
  range queueing on this HTTP/1.1-local server, not the manifest fetch
  (see probe).
- **Packed repeat ≤ loose repeat: NOT met.** 770 vs 686 ms median
  (+84 ms). Job 713 measured equal medians (713 vs 713); this run's packed
  repeat is slower and its p90 is higher (815 vs 764). The probe's return
  visit (single run) measured 719 ms, inside the packed array's range, so
  the series medians are the fair within-run yardstick.

## Timeline check (probe)

`probe-packed-4g.json` (one packed first + return + offline, same
throttle): first visit made **zero `archives.json` requests**; the first
`.pmtiles` request is a tile range, not a header read — `ground-overview-…`
with `Range: bytes=1299017-1309926` (the stamped range for
`/tiles/ground/10/212/387.pbf`), resource start 242 ms (no `bytes=0-16383`
header request anywhere in the first visit). All 12 first-visit `.pmtiles`
requests carry stamped tile ranges. On the return visit the first ranges
answered from the SW range cache (12 cached ranges; `rtd:load` 719 ms);
the offline return visit drew (`rtd:load` 328 ms). So the exact-range
stamp removes both the `archives.json` round-trip and the
header→directory serial chain on first visit, as designed; what remains
queueing is the 12 tile ranges themselves on this local server.

## Screenshots (read by the measuring agent, opening view light)

- `shot-packed-first.png`, `shot-packed-return.png`, `shot-loose-first.png`
  in this folder: all show the full opening map (ground, rail/bus lines,
  station labels, Union Station pills) with no missing tiles. All three
  PNGs are byte-identical (same MD5 `8374c8155e328bcbb81620eab756faeb`),
  and that MD5 also matches job 713's packed-return and loose-first
  captures — the opening view draws the same here with or without the
  stamp, packed or loose, first or return.

## Servers

`serve-range` on port 8788, PID 40295 (recorded, stopped after the runs;
the assigned 8789/live port was not needed and no dev servers were
started — the brief's measurement steps use serve-range). Nothing else
was started. Note: the first `npm run build:data` attempt stalled with no
output for several minutes (session interrupted); its orphaned process
(PID 26864, this worktree) was found still running on resume and was left
to finish the build rather than started twice — it exited cleanly and the
chain completed, so the artifacts above are that build's.
