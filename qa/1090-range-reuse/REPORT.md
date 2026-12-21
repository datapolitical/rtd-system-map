# #1090: a dropped and recreated tile re-downloads its PMTiles range

**Fixed and measured.** During a slow-4G zoom the drawing handoff drops the
tiles of drawings the camera has left; when a tile is asked for again, the page
read the same PMTiles range from the network again. The fix keeps completed
ranges in a bounded in-memory cache shared by a page's archives
(`public/js/sheets/pmtiles.js`, decision in
`docs/decisions/2026-12-21-1090-pmtiles-range-cache.md`), so the second read is
free. The sweep below shows zero duplicate range downloads in both themes.

## What the issue asks

From #1090 (found by #1077 on the live site): during a slow-4G z10 -> z16 zoom,
`ground-street-sw`'s 52,562-byte range and `ground-overview`'s 12,970-byte range
were fetched over the network twice, ~65 KB light / ~85 KB dark, 10-12% of the
sweep's PMTiles bytes; the zoom lands later than it has to on a slow phone.

Done when, in the issue's words:

- A tile dropped and recreated during the drawing handoff reuses the in-flight
  or completed range: the live slow-4G sweep (both themes) shows no network
  re-download of a range already fetched.
- Sweep landing time not worse; red/green unit test for the reuse; `npm test`
  green.

## Method

`qa/1067-slow-zoom/measure.mjs` (the `measure-1056.mjs` sweep plus the PMTiles
range waterfall from CDP) at the iPhone 14 Chromium profile, 390x844, slow 4G
(150 ms, 1.6 Mbps, CPU 4x), a 6 s linear ease z10 -> z16 from the hub, opening
view loaded first and unthrottled, service workers blocked (a first visit).
Before: the committed `first.js` bundle of the parent commit (`7dfcfd9`).
After: the same bundle rebuilt with this change. One run per theme each.

The local asset server answers a range request with **200 and the whole
file**, which the loader already caches whole (`whole`, #1067), so no range is
ever repeated locally. The live site's warm edge answers **206 with the
range** - the case in which the fault appears. To measure that case, a
temporary Pages middleware (never committed, reverted after the runs) served
`206` slices with `content-range` for `.pmtiles` requests, and `/tiles/*` was
temporarily routed through Functions for the runs. Everything else is the
normal `node scripts/dev.mjs site` on port 8788.

## Results

Duplicate range requests count every range asked for more than once in the
sweep; duplicate network bytes are the received bytes of the repeats.

| theme | before: requests | before: dup ranges | before: dup bytes | after: requests | after: dup ranges | after: dup bytes | landing (moveend) before -> after |
| --- | --- | --- | --- | --- | --- | --- | --- |
| light | 43 | 11 | 124,019 | 37 | 0 | 0 | 6.08 s -> 6.05 s |
| dark | 54 | 17 | 1,392 | 36 | 0 | 0 | 6.04 s -> 6.05 s |

- Total PMTiles network bytes fell 720,916 -> 686,305 (light) and
  687,697 -> 686,305 (dark). In dark, most repeats were answered by the HTTP
  disk cache (0 network bytes); in light they were downloaded again, e.g.
  `ground-street-sw` range `bytes=1663190-1715019` (52,087 bytes) three times.
- Landing time is the gesture's own 6 s in both versions (the handoff landed the
  drawing at moveend), so it is not worse; the saving is in the bytes, not in a
  shorter gesture.
- The tail cap was 45 s; every run caught up at moveend.

Runs: `before/runs/`, `after/runs/`, `before/summary.json`,
`after/summary.json`.

## Unit tests

`test/pmtiles-range-reuse.test.mjs` (4 tests):

- **Red on the parent:** `a dropped and recreated tile reuses its completed
  range` failed with `no range read again for a tile already read:
  bytes=0-16383, bytes=176-205, bytes=176-205` (the tile range read twice).
  The concurrent-read test passes on the parent too: in-flight reuse already
  existed, which is what the issue's "in-flight or completed" wording covers.
- **Green after:** the same tile read twice costs no second range read.
- The shared cache is keyed by archive URL plus range: an unkeyed variant
  returns `ground-tile` for the sheet's tile (the header range `bytes=0-16383`
  exists in every archive). The two-archive test catches it.
- The budget test: least recently used evicted, oversized ranges not kept.

## Pictures

`shots/light-z11.png`, `light-z13.png`, `light-z16.png`, `dark-z11.png`,
`dark-z13.png`, `dark-z16.png` (iPhone 14, Chromium, settled). Read by eye:
light z11 (lines, station names, letter chips, street names), light z16 (Union
Station, the bus concourse), dark z13 (the dark theme's lines, names and
chips). No blank or garbled tile. The change is a loader cache only - no style,
data or drawing code - so pictures cannot differ between before and after;
the load evidence above is the before/after pair.

## Not measured

- A real phone and the real live edge: the numbers are this Mac's Chromium
  with CDP throttling, and the 206 host is the temporary middleware above.
- The service-worker path on a return visit (its range cache already answers
  repeats from disk; this change saves that round trip too but was not
  measured separately).
