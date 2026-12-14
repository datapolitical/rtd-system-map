# #297 PMTiles measurement: PR #577 head f7509122 (packed stamp)

Measured on branch `mac/577-measure` at commit
`f75091229c0dd8645ed5958a79f54bd789c89015`, with the existing harness only.
No production code was edited. Method is the one in
[`qa/perf/pmtiles297/REPORT.md`](../pmtiles297/REPORT.md): fresh browser
context per pair, 390x844 Chromium (DSF 2, mobile, light), first visit then a
return visit in the same context (service worker + Cache Storage live);
yardstick is the page's `rtd:load` mark. Throttling `NET=4g` (9 Mbps down /
150 ms RTT) + `CPU=4`, linger 2000 ms. Range-capable server
`qa/perf/serve-range.mjs` on the assigned port 8788 (the earlier run used
8792; same machine, same server). 5 pairs per series, two harness series
(packed, loose) giving four medians, plus one probe run.

Data: `npm run build:data` on fresh RTD data packed 15,516 tiles into 24
PMTiles archives. `build:data` removes loose tiles (`pack-tiles
--remove-loose`), so the loose yardstick was restored same-build by
re-running `node scripts/tiles.mjs` (build artifacts only; `archives.json`
byte-identical to the `build:data` pack, same content hashes). The poster
stamp was taken with the primary route: `node scripts/poster.mjs
http://127.0.0.1:8788/` against serve-range. (The `poster-build` inside
`build:data` had stamped `data-early="{}"` with only 2 GL programs over its
non-range server; the serve-range run recorded `data-early=
{"ground":10,"sheet-1":10}`, 13 programs, and a `data-archives` equal to the
built `archives.json` — 24 entries.) Build artifacts (`public/index.html`
stamp, `public/og.png`, icons) were left uncommitted per the job brief;
only this measurement folder is committed.

## Tests

`node --test test/pmtiles-warm.test.mjs test/pmtiles-startup.test.mjs` —
**9 pass, 0 fail**. (Warm test's fake poster carries `data-archives` and the
updated assertion — no `archives.json` fetch — passes as written.)

## Results (opening view, `rtd:load` ms, median / p90 of 5)

| Visit | Packed (this build) | Loose `?tiles=loose` (same build) |
|---|---|---|
| First | **2111 / 2129** | 1806 / 1825 |
| Repeat | **713 / 787** | 713 / 749 |

Raw arrays: packed first [2111, 2129, 2099, 2112, 2088], repeat
[714, 695, 787, 700, 713]; loose first [1807, 1825, 1803, 1806, 1793],
repeat [713, 713, 676, 749, 717]. JSON: `packed-4g.json`, `loose-4g.json`
(this folder). Return visits SW-controlled 5/5 in both series; packed first
visit made 16 `.pmtiles` range requests and 0 loose requests.

Done-when from the brief (old-build references: loose first 1603 ms, loose
repeat 547 ms):

- **Packed first ≤ loose first: NOT met.** 2111 vs 1806 ms median (+305 ms,
  arrays tight and non-overlapping). For context the stamp improved packed
  first vs the previous packed-fixed build on this machine class (2217 ms
  then) and loose itself measured slower this run than on the old build
  (1806 vs 1603 ms; shared Mac with other jobs running, fresh data), so the
  within-run comparison is the yardstick.
- **Packed repeat ≤ loose repeat: met (equal medians).** 713 vs 713 ms;
  p90 787 vs 749 ms.

## Timeline check (probe)

`probe-packed-4g.json` (one packed first + return + offline, same throttle):
first visit made **zero `archives.json` requests**; the first `.pmtiles`
range request (`ground-overview-…pmtiles`, `bytes=0-16383`) started at
237 ms. On the return visit the first range answered from the SW range
cache (start 82 ms, end 85 ms; 16 cached ranges); the offline return visit
drew (`rtd:load` 326 ms). So the build-time stamp removes the
`archives.json` round-trip as designed; the remaining first-visit gap is
the serial header→directory→tile ranges queueing on this HTTP/1.1-local
server (the earlier report's remaining cause), not the manifest fetch.

## Screenshots (read by the measuring agent, opening view light)

- `shot-packed-first.png`, `shot-packed-return.png`, `shot-loose-first.png`
  in this folder: all show the full opening map (ground, rail/bus lines,
  station labels, Union Station pills) with no missing tiles.
  `shot-packed-return.png` is byte-identical to `shot-loose-first.png`
  (same MD5); the packed-first PNG differs only in compression bytes and
  reads identically.

## Servers

`serve-range` on port 8788, PID 9363 (recorded, stopped after the runs; the
assigned 8789/live port was not needed and no dev servers were started —
the brief's measurement steps use serve-range). Nothing else was started.
