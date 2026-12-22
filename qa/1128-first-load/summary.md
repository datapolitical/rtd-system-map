## Timing

| case | n | TTFB | FCP | rtd:main | map-made | ready | idle | TBT | KB | req |
|---|---|---|---|---|---|---|---|---|---|---|
| typical light | 2 | 4 | 252 | 754 | 1316 | **2158** (2158-2247) | 2214 | 126 | 776.5 | 21 |
| typical dark | 2 | 4 | 272 | 760 | 1324 | **2148** (2148-2174) | 2193 | 136 | 776.5 | 21 |
| fast4g light | 1 | 6 | 304 | 2277 | 3170 | **4970** (4970-4970) | 5014 | 104 | 776.4 | 20 |
| fast4g dark | 1 | 5 | 268 | 2267 | 3169 | **4971** (4971-4971) | 5015 | 111 | 776.5 | 20 |

## Bytes by type, before ready (one run; the waterfall is the same every run)

| type | KB | requests |
|---|---|---|
| script | 379.7 | 8 |
| tiles | 255.7 | 4 |
| glyphs | 42.8 | 3 |
| font | 38.8 | 1 |
| document | 28.7 | 1 |
| data | 20.3 | 2 |
| style | 10.5 | 2 |
| **total** | **776.6** | **21** |

## Requests before ready

| start | end | KB | type | initiator | url | range | stamped tiles in range |
|---|---|---|---|---|---|---|---|
| 0 | 209 | 28.7 | document |  | / |  |  |
| 241 | 767 | 293.9 | script | / | /vendor/maplibre-gl.mjs |  |  |
| 244 | 551 | 59.8 | script | / | /js/sheets/first.js |  |  |
| 244 | 451 | 10.4 | style | / | /vendor/maplibre-gl.css |  |  |
| 439 | 615 | 2.4 | script | / | /js/sheets/startup.js |  |  |
| 780 | 1004 | 13.9 | glyphs | / | /vendor/glyphs/Overpass%20Medium/0-255.pbf |  |  |
| 781 | 1007 | 14.2 | glyphs | / | /vendor/glyphs/Overpass%20SemiBold/0-255.pbf |  |  |
| 781 | 1011 | 14.7 | glyphs | / | /vendor/glyphs/Overpass%20ExtraBold/0-255.pbf |  |  |
| 781 | 959 | 0.2 | style | / | /vendor/maplibre-gl.css |  |  |
| 785 | 1039 | 38.8 | font |  | /vendor/overpass-latin.woff2 |  |  |
| 802 | 1003 | 7.3 | script | / | /js/loadlog.js |  |  |
| 829 | 1139 | 2.4 | script | /js/sheets/first.js | /js/sheets/address.js |  |  |
| 831 | 1182 | 3.5 | data | /js/sheets/first.js | /data/meta.json |  |  |
| 831 | 1204 | 16.8 | data | /js/sheets/first.js | /data/sheets.json |  |  |
| 1004 | 1200 | 11.7 | script | /js/loadlog.js | /js/lang.js |  |  |
| 1140 | 1322 | 1.4 | script | /js/sheets/address.js | /js/sheets/times.js |  |  |
| 1397 | 1659 | 47.8 | tiles | / | /tiles/ground-overview-8251e1f7a9f5.pmtiles |  |  |
| 1397 | 1800 | 26.3 | tiles | / | /tiles/ground-overview-8251e1f7a9f5.pmtiles | bytes=1391337-1418039 | 2 |
| 1397 | 1748 | 140.9 | tiles | / | /tiles/sheet-1-overview-4a3c44def608.pmtiles |  |  |
| 1397 | 1814 | 40.7 | tiles | / | /tiles/sheet-1-overview-4a3c44def608.pmtiles | bytes=386389-427882 | 2 |
| 1402 | 1576 | 0.8 | script | /js/sheets/first.js | /js/live-phrases.js |  |  |

## Requests after ready

| start | end | KB | type | initiator | url |
|---|---|---|---|---|---|
| 2491 | 2708 | 16.2 | tiles | /js/sheets/first.js | /tiles/sheet-0-overview-2ae2d1d126d7.pmtiles |
| 2492 | 2709 | 16.2 | tiles | /js/sheets/first.js | /tiles/ground-overview-8251e1f7a9f5.pmtiles |
| 2513 | 2728 | 28.7 | data | /js/sheets/faults.js | /deploy-manifest.json |
| 2764 | open | 0 | tiles | /js/sheets/faults.js | /tiles/sheet-0-overview-2ae2d1d126d7.pmtiles |
| 2764 | open | 0 | tiles | /js/sheets/faults.js | /tiles/sheet-0-overview-2ae2d1d126d7.pmtiles |
| 2765 | open | 0 | tiles | /js/sheets/faults.js | /tiles/sheet-0-overview-2ae2d1d126d7.pmtiles |
| 2765 | open | 0 | tiles | /js/sheets/faults.js | /tiles/sheet-0-overview-2ae2d1d126d7.pmtiles |
| 2766 | open | 0 | tiles | /js/sheets/faults.js | /tiles/ground-overview-8251e1f7a9f5.pmtiles |
| 2766 | open | 0 | tiles | /js/sheets/faults.js | /tiles/ground-overview-8251e1f7a9f5.pmtiles |
| 2767 | open | 0 | tiles | /js/sheets/faults.js | /tiles/ground-overview-8251e1f7a9f5.pmtiles |
| 2767 | open | 0 | tiles | /js/sheets/faults.js | /tiles/ground-overview-8251e1f7a9f5.pmtiles |

## Tiles before ready, by archive (stamped = asked for by the opening warm-up)

| archive | ranges | KB | ranges the warm-up stamped |
|---|---|---|---|
| ground-overview-8251e1f7a9f5.pmtiles | 2 | 74.1 | 2 |
| sheet-1-overview-4a3c44def608.pmtiles | 2 | 181.6 | 2 |

## JS coverage at ready (site scripts only)

| script | source KB | used KB | unused KB | unused % | transfer KB | est. unused transfer KB |
|---|---|---|---|---|---|---|
| /vendor/maplibre-gl.mjs | 1079.8 | 404.2 | 675.7 | 63% | 293.4 | 183.6 |
| /js/sheets/first.js | 171.7 | 90.9 | 80.8 | 47% | 59.4 | 28 |
| /js/loadlog.js | 18 | 5 | 13 | 72% | 6.9 | 5 |
| /js/lang.js | 35.9 | 27.3 | 8.7 | 24% | 11.3 | 2.7 |
| / | 23.5 | 15.5 | 8 | 34% | 0 | 0 |
| /js/sheets/address.js | 5.1 | 3.3 | 1.8 | 36% | 2.1 | 0.7 |
| /js/sheets/startup.js | 4.8 | 3.3 | 1.5 | 31% | 2.1 | 0.6 |
| /js/sheets/times.js | 2.2 | 1.5 | 0.7 | 33% | 1.1 | 0.3 |
| /js/live-phrases.js | 0.6 | 0.5 | 0.1 | 20% | 0.4 | 0.1 |
| **total** | **1341.8** | **551.5** | **790.2** | **59%** | | **~221** |

## CPU self time (timing run, no coverage overhead)

- 979 ms ((idle))
- 756 ms /vendor/maplibre-gl.mjs
- 317 ms ((program))
- 93 ms /js/sheets/first.js
- 64 ms ((garbage collector))
- 60 ms /
- 13 ms (native)
- 4 ms (fetch)
- 3 ms /js/loadlog.js
- 2 ms (_setupGlobalListenersRemovalDetection)
- 2 ms (dispatchEvent)
- 1 ms (requestIdleCallback)

Top functions:
- 979 ms (idle) ((idle)):0
- 317 ms (program) ((program)):0
- 90 ms receive /vendor/maplibre-gl.mjs:5
- 64 ms Cl /vendor/maplibre-gl.mjs:5
- 64 ms (garbage collector) ((garbage collector)):0
- 43 ms CM /vendor/maplibre-gl.mjs:847
- 25 ms parse /vendor/maplibre-gl.mjs:5
- 19 ms updateBucketOpacities /vendor/maplibre-gl.mjs:5
- 18 ms (anon) /:737
- 18 ms e /vendor/maplibre-gl.mjs:5
- 16 ms A /vendor/maplibre-gl.mjs:5
- 15 ms (anon) /vendor/maplibre-gl.mjs:5
- 14 ms xp /js/sheets/first.js:2
- 12 ms (anon) /js/sheets/first.js:2
- 12 ms updateLayerOpacities /vendor/maplibre-gl.mjs:5

## Long tasks (timing run)

[[249,52],[346,70],[1323,85],[1409,155],[2030,69],[2194,57]]
