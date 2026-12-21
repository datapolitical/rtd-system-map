# #1077: live slow-4G sweep, and the dev server's whole-archive answers

Measured 2026-12-21 on a GitHub Actions runner (ubuntu-24.04, Chromium via
Playwright).

**Host measured:** `https://map.chrisfnicholson.com`, the canonical production
address (`functions/_middleware.js`). The bare `rtd-system-map.pages.dev` host
answers a Range request with 200 and the whole file by design
(`docs/upkeep.md`, "A preview that honours Range requests"), so it cannot
measure what a rider gets on the real site. The custom domain answered 206
with `content-range` before the sweep started (a 100-byte range of
`ground-overview-*.pmtiles` was exactly 100 bytes).

**Live build:** `deploy-manifest.json` named commit
`644322e9` on `main` (deployed 2026-12-21T09:55Z). The archive hashes the runs
read are still served now, so the runs are of this build.

## Method

The #1067 scripts, unchanged: iPhone 14 profile in Chromium (390x844), slow 4G
(150 ms RTT, 1.6 Mbps down, CPU 4x), service workers blocked, the opening view
loaded unthrottled and settled, then a 6 s linear ease z10 -> z16.

- `node qa/1067-slow-zoom/measure-1056.mjs --url https://map.chrisfnicholson.com --profiles slow4g --themes light,dark --captures 0 --out qa/1077-live-slow/timing2`
  (landing time; two runs per theme, the script's default)
- `node qa/1067-slow-zoom/measure.mjs --url https://map.chrisfnicholson.com --profiles slow4g --themes light,dark --out qa/1077-live-slow/waterfall`
  (every request with status, Range header, bytes and archive; one run per theme)

The earlier one-run timing set is `qa/1077-live-slow/timing/`.

## Landing time (live, slow 4G)

`measure-1056.mjs`, per run:

| theme | run | gesture end | landing | stretched | share |
| --- | --- | --- | --- | --- | --- |
| light | 1 | 6528.9 ms | 10695.6 ms | 9524 ms | 89% |
| light | 2 | 6256.2 ms | 6256.2 ms | 3967 ms | 63% |
| dark | 1 | 6244.1 ms | 6244.1 ms | 3893 ms | 62% |
| dark | 2 | 6378.0 ms | 6378.0 ms | 4004 ms | 63% |

Four of five runs land (the landing drawing becomes active) at the end of the
6 s gesture; one light run landed 4.2 s after it. The stretched overview lasts
about 4 s of the gesture, which is close to the transfer floor: ~0.7 MB at
1.6 Mbps is ~3.5 s.

## Bytes per sweep (live, slow 4G)

`measure.mjs`. "Recorded" is everything the script logs (PMTiles, glyph
`.pbf` files, `deploy-manifest.json`); "PMTiles" is the archives alone.

| theme | PMTiles requests | PMTiles bytes | recorded total | window | stop |
| --- | --- | --- | --- | --- | --- |
| slow light | 28 | 636,861 B | 688,669 B | 10.61 s | caught-up |
| slow dark | 31 | 725,502 B | 777,310 B | 11.32 s | caught-up |
| typical light | 29 | 570,132 B | 621,942 B | 10.25 s | caught-up |
| typical dark | 31 | 570,125 B | 621,935 B | 6.29 s | caught-up |

Typical 4G (`qa/1077-live-slow/waterfall-typical/`) is in the same range: the
bytes are what the drawings need, and the faster link only lands sooner. The
three dark typical requests with no status were still in flight when the run
stopped at caught-up (no bytes recorded), not whole-archive 200s.

**Every PMTiles request on the live site was 206 with a `Range` header** (28 of
28 slow light, 31 of 31 slow dark, 29 of 29 typical light, 28 answered of 31
typical dark). No archive was fetched whole.

| archive | light req / ranges / bytes | dark req / ranges / bytes |
| --- | --- | --- |
| ground-mid | 8 / 8 / 184,834 | 11 / 11 / 253,543 |
| ground-street-sw | 8 / 5 / 179,730 | 8 / 5 / 199,659 |
| sheet-1.5-overview | 5 / 5 / 174,645 | 5 / 5 / 174,645 |
| ground-overview | 5 / 4 / 61,778 | 5 / 4 / 61,778 |
| sheet-4-street | 2 / 2 / 35,874 | 2 / 2 / 35,877 |
| glyph `0-255.pbf` | 3 / 1 / 47,832 | 3 / 1 / 47,832 |
| glyph `8192-8447.pbf` | 1 / 1 / 3,293 | 1 / 1 / 3,293 |
| deploy-manifest.json | 1 / 1 / 683 | 1 / 1 / 683 |

Where the PMTiles bytes go:

- **16 KiB header page reads**: 4 archives x 16,384 = 65,536 B (10% light,
  9% dark). One per archive opened; the PMTiles header itself is far smaller.
- **Duplicate ranges re-downloaded**: 65,532 B light, 85,464 B dark (10-12%).
  The same range was fetched twice over the network after a tile was dropped
  and recreated: `ground-street-sw` `bytes=1671145-1723706` (52,562 B) twice
  in both themes, `ground-overview` `bytes=1610321-1623290` (12,970 B) twice in
  light, `ground-street-sw` `bytes=1723707-1743032` (19,326 B) twice in dark.
  Later repeats of the same keys are disk-cache hits (0 B).
- **The rest** (~505 KB light, ~575 KB dark): unique directory and tile reads
  for the bands the camera passed through and for the landing drawing. Ground
  tiles are the largest share (ground-mid plus ground-street ~57%).

The largest avoidable part is the duplicate range download (a proposed issue,
not filed from this job):

> **Title:** A dropped and recreated tile re-downloads its PMTiles range
>
> During a slow-4G z10->z16 zoom on the live site, `ground-street-sw`'s
> 52,562-byte range was fetched over the network twice (once more in dark),
> and `ground-overview`'s 12,970-byte range twice in light: ~65 KB light /
> ~85 KB dark, 10-12% of the sweep's PMTiles bytes. The later re-requests hit
> the disk cache, so only the first repeat costs network. The loader should
> share/keep the in-flight or completed range so a tile that is dropped and
> recreated during the handoff does not pay for the same bytes again.

## The dev server (fixed in this branch)

`wrangler pages dev` serves static assets whole whatever Range asks:
`curl -H 'Range: bytes=0-99' /tiles/ground-overview-*.pmtiles` before the fix
returned **HTTP 200 with all 1,717,918 bytes**. That is why the #1067 dev runs
counted whole archives (9.3 MB on typical 4G, ~55 s slow-4G landing) while the
live site sent a byte-range sweep of about 0.6 MB.

The dev server now answers 206: `scripts/lib/serve-page.mjs` writes a dev-only
`_routes.json` that lets `/tiles/*.pmtiles` reach the one Function (the tracked
`public/_routes.json` still excludes all of `/tiles`), `scripts/dev.mjs`'s
command sets `DEV_BYTE_RANGES=1`, and `functions/_middleware.js` answers the
single range from the asset (206 with `Content-Range`, 416 past EOF, whole file
for anything else). After the fix the same curl returns **HTTP 206,
`Content-Range: bytes 0-99/1717918`, 100 bytes equal to the file's first 100**.

The same waterfall script against the fixed dev server
(`qa/1077-dev-slow/waterfall/`):

| theme | PMTiles requests | PMTiles bytes | recorded total | window |
| --- | --- | --- | --- | --- |
| light | 25 | 628,023 B | 740,281 B | 9.04 s |
| dark | 26 | 575,988 B | 688,253 B | 6.17 s |

All answered PMTiles requests were 206 with a Range (one dark request was
still in flight when the run ended, so it has no status). The dev numbers now
track the live ones; the remaining differences are build-to-build archive
sizes and glyph files.

Tests: `test/dev-ranges.test.mjs` (range parsing, 206 slice, 416, HEAD,
fall-through), `test/serve-page.test.mjs` (dev `_routes.json` rewritten, tracked
one unchanged), `test/ports.test.mjs` (the binding is on the site server only).
The full suite (`npm test`) ran 2,272 tests: 2,271 pass, 1 skip, 0 fail (a first
run had one failure that did not reproduce on the rerun).
