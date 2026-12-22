# Return visit load: what is re-downloaded, and how fast is it ready (#1229)

Measured on the live site (`RTD_SITE_URL`; the address is not written here) on
2026-12-22 22:30–22:41 UTC, 10 runs per profile, on the deploy of main commit
`5a28c08882718878bd4dc44cd4c98cfc3ed963a8` (built 21:48:18, deployed 22:11:27).

- **Script:** `qa/return-visit/measure.mjs` (raw data in `qa/return-visit/raw.json`).
  `qa/return-visit/faketime.c` advances only the browser process's real-time
  clock, so a return visit keeps the browser profile, HTTP cache, service
  worker and Cache Storage while the clock moves +60 s or +86400 s.
- **Phone / browser:** Chromium (Playwright), Pixel 7 UA, 390x844, DPR 2,
  mobile + touch, CPU throttled 4x.
- **Profiles:** `typical` = 9 Mbps down / 3 Mbps up / 170 ms RTT;
  `slow4g` = 1.6 Mbps down / 750 Kbps up / 150 ms RTT (DevTools Fast 4G).
- **Visits per run:** `first` (cold profile) -> `return1m` (+60 s) ->
  `return1d` (+86400 s). `toReady` ends at `rtd:load` (`sheetsready`);
  `afterReady` is the service worker's background save / revalidation and
  late fetches after that mark.
- **Ready** is the page's `rtd:load` mark. **Downloaded bytes** are encoded
  wire bytes; **304 bytes** are response headers on revalidations; **cached**
  requests were answered from Cache Storage or disk cache with no network body.
  RUM (`/cdn-cgi/rum` and Cloudflare's external beacon) is included in totals
  and shown separately in the type tables.

## Measurements

### Headline: return visits before the HTML fix

The page opens from the service worker cache almost immediately (TTFB 2–3 ms
on return) and `rtd:load` is ~3.0 s typical / ~2.9–3.1 s slow 4G, because the
saved page is served first. What still crosses the wire on a return is:

- **1 day later:** 31.9 KB in 4 downloaded requests (typical) / 32.0 KB in 4
  (slow 4G), plus 34 conditional revalidations (304s, ~17.7–18.1 KB of headers)
  and ~40 cache hits. **30.6 KB of the 31.9 KB is the unchanged HTML page**
  re-downloaded by the service worker's background build check.
- **1 minute later:** 264.4 KB in 10 requests (typical) / 341.6 KB in 16
  (slow 4G). This is the same 30.6 KB HTML plus 232.4 KB (typical) / 309.7 KB
  (slow 4G) of PMTiles ranges re-downloaded because the first visit warmed
  merged ranges while the return visit asks for exact per-tile ranges.
- **First visit:** 1336.6–1336.8 KB in 52 requests to ready + idle. Of that,
  546.8 KB is PMTiles ranges, 393.5 KB vendor JS (MapLibre + worker),
  122.8 KB other JS, 64.5 KB first-frame bundle, 61.2 KB HTML (the page plus
  the worker's initial save fetch), 45.7 KB glyphs, 39.0 KB font, 33.5 KB
  JSON, 8.2 KB GeoJSON.

`rtd:load` p90 is 4142 ms typical / 6553 ms slow 4G; first visit p90 is
~4.1 s / ~6.6 s. Returns are ~3.0–3.2 s p90 on both profiles.

### typical

Time to ready and other page timings, median / p90 ms over 10 runs:

| Visit | Ready | Idle | TTFB | FCP | TBT | Settle |
|---|---:|---:|---:|---:|---:|---:|
| first | 3929 / 4142 | 4213.5 / 4423 | 130 / 176 | 376 / 396 | 1962 / 2144 | 7026 / 7435 |
| return1m | 3002.5 / 3120 | 3316.5 / 3460 | 2 / 3 | 172 / 196 | 1875 / 2027 | 2659 / 2835 |
| return1d | 3031.5 / 3245 | 3338.5 / 3563 | 2 / 3 | 174 / 192 | 1904.5 / 2033 | 2713 / 3102 |

Network by window (all requests, including the Cloudflare RUM beacon), median / p90:

| Visit | Window | Downloaded bytes | Downloaded reqs | 304 reqs | 304 bytes | Cached reqs |
|---|---|---:|---:|---:|---:|---:|
| first | all | 1336.6 KB / 1336.6 KB | 52 / 52 | 21 / 22 | 11.2 KB / 11.7 KB | 1 / 1 |
| first | toReady | 932.2 KB / 932.2 KB | 21 / 21 | 0 / 0 | 0.0 KB / 0.0 KB | 1 / 1 |
| first | afterReady | 404.4 KB / 404.4 KB | 31 / 31 | 21 / 22 | 11.2 KB / 11.7 KB | 0 / 0 |
| return1m | all | 264.4 KB / 264.4 KB | 10 / 10 | 36 / 36 | 19.0 KB / 19.0 KB | 31.5 / 33 |
| return1m | toReady | 232.5 KB / 232.5 KB | 7 / 7 | 2 / 2 | 0.8 KB / 0.8 KB | 21 / 21 |
| return1m | afterReady | 31.9 KB / 31.9 KB | 3 / 3 | 34 / 34 | 18.1 KB / 18.1 KB | 10.5 / 12 |
| return1d | all | 31.9 KB / 32.0 KB | 4 / 4 | 34 / 34 | 17.7 KB / 17.7 KB | 39.5 / 40 |
| return1d | toReady | 0.1 KB / 0.1 KB | 1 / 1 | 2 / 2 | 0.6 KB / 0.6 KB | 26 / 26 |
| return1d | afterReady | 31.9 KB / 31.9 KB | 3 / 3 | 32 / 32 | 17.1 KB / 17.1 KB | 13.5 / 14 |

By resource type, all window, median over 10 runs:

| Visit | Type | Downloaded bytes | Downloaded reqs | 304 reqs | 304 bytes | Cached reqs |
|---|---|---:|---:|---:|---:|---:|
| first | html | 61.2 KB | 2 | 0 | 0.0 KB | 0 |
| first | js-first | 64.5 KB | 1 | 1 | 0.5 KB | 0 |
| first | js-other | 122.8 KB | 20 | 11 | 5.9 KB | 0 |
| first | vendor-js | 393.5 KB | 2 | 2 | 1.1 KB | 0 |
| first | vendor-css | 9.7 KB | 1 | 1 | 0.5 KB | 0 |
| first | vendor-font | 39.0 KB | 1 | 1 | 0.5 KB | 0 |
| first | glyphs | 45.7 KB | 3 | 3 | 1.6 KB | 0 |
| first | tiles-pmtiles | 546.8 KB | 14 | 0 | 0.0 KB | 0 |
| first | data-json | 33.5 KB | 3 | 2 | 1.1 KB | 0 |
| first | data-geojson | 8.2 KB | 1 | 0 | 0.0 KB | 0 |
| first | rum | 10.3 KB | 2 | 0 | 0.0 KB | 1 |
| first | other | 1.3 KB | 2 | 0 | 0.0 KB | 0 |
| return1m | html | 30.6 KB | 1 | 0 | 0.0 KB | 1 |
| return1m | js-first | 0.0 KB | 0 | 1 | 0.5 KB | 1 |
| return1m | js-other | 0.0 KB | 0 | 22 | 11.7 KB | 13.5 |
| return1m | vendor-js | 0.0 KB | 0 | 2 | 1.1 KB | 2 |
| return1m | vendor-css | 0.0 KB | 0 | 1 | 0.5 KB | 1 |
| return1m | vendor-font | 0.0 KB | 0 | 1 | 0.5 KB | 1 |
| return1m | glyphs | 0.0 KB | 0 | 3 | 1.6 KB | 3 |
| return1m | tiles-pmtiles | 232.4 KB | 6 | 0 | 0.0 KB | 6 |
| return1m | data-json | 0.0 KB | 0 | 5 | 2.4 KB | 2 |
| return1m | data-geojson | 0.0 KB | 0 | 1 | 0.5 KB | 0 |
| return1m | rum | 0.0 KB | 1 | 0 | 0.0 KB | 1 |
| return1m | other | 1.3 KB | 2 | 0 | 0.0 KB | 0 |
| return1d | html | 30.6 KB | 1 | 0 | 0.0 KB | 1 |
| return1d | js-first | 0.0 KB | 0 | 1 | 0.5 KB | 1 |
| return1d | js-other | 0.0 KB | 0 | 20 | 10.6 KB | 16.5 |
| return1d | vendor-js | 0.0 KB | 0 | 2 | 1.1 KB | 2 |
| return1d | vendor-css | 0.0 KB | 0 | 1 | 0.5 KB | 1 |
| return1d | vendor-font | 0.0 KB | 0 | 1 | 0.5 KB | 1 |
| return1d | glyphs | 0.0 KB | 0 | 3 | 1.6 KB | 3 |
| return1d | tiles-pmtiles | 0.0 KB | 0 | 0 | 0.0 KB | 12 |
| return1d | data-json | 0.0 KB | 0 | 4 | 2.1 KB | 2 |
| return1d | data-geojson | 0.0 KB | 0 | 1 | 0.6 KB | 0 |
| return1d | rum | 0.1 KB | 1 | 1 | 0.0 KB | 0 |
| return1d | other | 1.3 KB | 2 | 0 | 0.0 KB | 0 |
### slow4g

Time to ready and other page timings, median / p90 ms over 10 runs:

| Visit | Ready | Idle | TTFB | FCP | TBT | Settle |
|---|---:|---:|---:|---:|---:|---:|
| first | 6353.5 / 6553 | 6653.5 / 6826 | 111 / 132 | 316 / 320 | 2406.5 / 2490 | 6789 / 6960 |
| return1m | 2889.5 / 3006 | 3226.5 / 3347 | 3 / 3 | 170 / 180 | 1756.5 / 1828 | 2585 / 2949 |
| return1d | 3068.5 / 3177 | 3366.5 / 3514 | 2 / 2 | 168 / 172 | 1916.5 / 2022 | 2421.5 / 2933 |

Network by window (all requests, including the Cloudflare RUM beacon), median / p90:

| Visit | Window | Downloaded bytes | Downloaded reqs | 304 reqs | 304 bytes | Cached reqs |
|---|---|---:|---:|---:|---:|---:|
| first | all | 1336.8 KB / 1336.9 KB | 52 / 52 | 21 / 21 | 11.2 KB / 11.2 KB | 1 / 1 |
| first | toReady | 932.4 KB / 932.5 KB | 21 / 21 | 0 / 0 | 0.0 KB / 0.0 KB | 1 / 1 |
| first | afterReady | 404.4 KB / 404.4 KB | 31 / 31 | 21 / 21 | 11.2 KB / 11.2 KB | 0 / 0 |
| return1m | all | 341.6 KB / 341.6 KB | 16 / 16 | 36 / 36 | 19.0 KB / 19.0 KB | 27 / 27 |
| return1m | toReady | 309.7 KB / 309.7 KB | 13 / 13 | 2 / 2 | 0.8 KB / 0.8 KB | 15 / 15 |
| return1m | afterReady | 31.9 KB / 31.9 KB | 3 / 3 | 34 / 34 | 18.1 KB / 18.1 KB | 12 / 12 |
| return1d | all | 32.0 KB / 32.0 KB | 4 / 4 | 34 / 34 | 17.7 KB / 17.7 KB | 40 / 40 |
| return1d | toReady | 0.1 KB / 0.1 KB | 1 / 1 | 2 / 2 | 0.6 KB / 0.6 KB | 26 / 26 |
| return1d | afterReady | 31.9 KB / 31.9 KB | 3 / 3 | 32 / 32 | 17.1 KB / 17.1 KB | 14 / 14 |

By resource type, all window, median over 10 runs:

| Visit | Type | Downloaded bytes | Downloaded reqs | 304 reqs | 304 bytes | Cached reqs |
|---|---|---:|---:|---:|---:|---:|
| first | html | 61.2 KB | 2 | 0 | 0.0 KB | 0 |
| first | js-first | 64.6 KB | 1 | 1 | 0.5 KB | 0 |
| first | js-other | 122.8 KB | 20 | 11 | 5.9 KB | 0 |
| first | vendor-js | 393.5 KB | 2 | 2 | 1.1 KB | 0 |
| first | vendor-css | 10.0 KB | 1 | 1 | 0.5 KB | 0 |
| first | vendor-font | 39.0 KB | 1 | 1 | 0.5 KB | 0 |
| first | glyphs | 45.7 KB | 3 | 3 | 1.6 KB | 0 |
| first | tiles-pmtiles | 546.8 KB | 14 | 0 | 0.0 KB | 0 |
| first | data-json | 33.5 KB | 3 | 2 | 1.1 KB | 0 |
| first | data-geojson | 8.3 KB | 1 | 0 | 0.0 KB | 0 |
| first | rum | 10.3 KB | 2 | 0 | 0.0 KB | 1 |
| first | other | 1.3 KB | 2 | 0 | 0.0 KB | 0 |
| return1m | html | 30.6 KB | 1 | 0 | 0.0 KB | 1 |
| return1m | js-first | 0.0 KB | 0 | 1 | 0.5 KB | 1 |
| return1m | js-other | 0.0 KB | 0 | 22 | 11.7 KB | 15 |
| return1m | vendor-js | 0.0 KB | 0 | 2 | 1.1 KB | 2 |
| return1m | vendor-css | 0.0 KB | 0 | 1 | 0.5 KB | 1 |
| return1m | vendor-font | 0.0 KB | 0 | 1 | 0.5 KB | 1 |
| return1m | glyphs | 0.0 KB | 0 | 3 | 1.6 KB | 3 |
| return1m | tiles-pmtiles | 309.7 KB | 12 | 0 | 0.0 KB | 0 |
| return1m | data-json | 0.0 KB | 0 | 5 | 2.4 KB | 2 |
| return1m | data-geojson | 0.0 KB | 0 | 1 | 0.5 KB | 0 |
| return1m | rum | 0.1 KB | 1 | 0 | 0.0 KB | 1 |
| return1m | other | 1.3 KB | 2 | 0 | 0.0 KB | 0 |
| return1d | html | 30.6 KB | 1 | 0 | 0.0 KB | 1 |
| return1d | js-first | 0.0 KB | 0 | 1 | 0.5 KB | 1 |
| return1d | js-other | 0.0 KB | 0 | 20 | 10.6 KB | 17 |
| return1d | vendor-js | 0.0 KB | 0 | 2 | 1.1 KB | 2 |
| return1d | vendor-css | 0.0 KB | 0 | 1 | 0.5 KB | 1 |
| return1d | vendor-font | 0.0 KB | 0 | 1 | 0.5 KB | 1 |
| return1d | glyphs | 0.0 KB | 0 | 3 | 1.6 KB | 3 |
| return1d | tiles-pmtiles | 0.0 KB | 0 | 0 | 0.0 KB | 12 |
| return1d | data-json | 0.0 KB | 0 | 4 | 2.1 KB | 2 |
| return1d | data-geojson | 0.0 KB | 0 | 1 | 0.6 KB | 0 |
| return1d | rum | 0.1 KB | 1 | 1 | 0.0 KB | 0 |
| return1d | other | 1.3 KB | 2 | 0 | 0.0 KB | 0 |

## Cache headers the site sends

Probed with `Accept-Encoding: br, gzip` and a conditional request using the
returned ETag (or `If-Modified-Since` when there was no ETag):

| Resource | Path | 200 | Conditional | Cache-Control | ETag / Last-Modified | Notes |
|---|---|---:|---:|---|---|---|
| HTML | `/` | 200 | **200 (no 304)** | `public, max-age=0, must-revalidate` | **no ETag; `Last-Modified` moves every request** | fault fixed below |
| first-frame JS | `/js/sheets/first.js` | 200 | 304 | `public, max-age=0, must-revalidate` | `W/"b88da2…"` | revalidates |
| other JS | `/js/sheets/main.js` | 200 | 304 | `public, max-age=0, must-revalidate` | `W/"326a46…"` | revalidates |
| vendor JS | `/vendor/maplibre-gl.mjs` | 200 | 304 | `private, max-age=0, must-revalidate, no-transform` | `"3bf4ba…-br"` | middleware, edge `BYPASS`, `CDN-Cache-Control: no-store` |
| vendor CSS | `/vendor/maplibre-gl.css` | 200 | 304 | `public, max-age=0, must-revalidate` | `W/"7768d7…"` | revalidates |
| vendor font | `/vendor/overpass-latin.woff2` | 200 | 304 | `public, max-age=0, must-revalidate` | `"b388c5…"` | revalidates |
| glyphs | `/vendor/glyphs/Overpass%20Medium/0-255.pbf` | 200 | 304 | `public, max-age=0, must-revalidate` | `W/"548fa0…"` | `application/x-protobuf`, br |
| PMTiles range | `/tiles/ground-overview-….pmtiles` (`Range: bytes=…`) | 206 | 304 | `public, max-age=31536000, immutable` | `"b22d36…"` | hashed filename; safe to cache 1 year |
| data JSON | `/data/meta.json` | 200 | 304 | `public, max-age=0, must-revalidate` | `W/"32780e…"` | revalidates |
| data GeoJSON | `/data/landmarks.geojson` | 200 | 304 | `public, max-age=0, must-revalidate` | `W/"204996…"` | revalidates |
| service worker | `/sw.js` | 200 | 304 | `no-cache` | `W/"60d93e…"` | revalidates every load |
| asset | `/manifest.webmanifest` | 200 | 304 | `public, max-age=0, must-revalidate` | `W/"b2cf1a…"` | revalidates |

`public/_headers` gives `/js/*` and `/tiles/*.pmtiles` explicit cache rules;
the other static types get the same `public, max-age=0, must-revalidate`
default from Pages. The maplibre bundle's `private` / `CDN-Cache-Control:
no-store` is the middleware's variant-safe rule for its precompressed body.

## Findings: what is re-downloaded, and what is cached too long

### 1. HTML re-downloaded on every return though unchanged — fixed

The site sent no ETag for `/`, and its `Last-Modified` was the current second
on every request (`22:35:11`, `22:35:12`, …), so `If-Modified-Since` always
returned a full 200 (110,676 decoded bytes, ~31.3 KB brotli). The service
worker serves the saved page at once and then revalidates every saved file in
the background; for `/` that re-downloaded 30.6 KB of unchanged HTML on every
`return1m` and `return1d` (1 request each). It also accounts for the second
HTML download on the first visit (the worker's initial `keep` fetch): 61.2 KB
in 2 requests instead of 30.6 KB.

**Fix (committed, not deployed from this job):** `functions/_middleware.js`
now handles `/` (and `/index.html`) on the canonical/preview hosts. It takes
the asset's stable ETag via a HEAD on `env.ASSETS` (falling back to a SHA-256
of the served bytes), serves the page with `ETag: W/"…"` and no moving
`Last-Modified`, and answers a matching `If-None-Match` with 304 and no body.
The body and its `Content-Encoding` are still whatever `context.next()`
served. Test: `test/index-etag.test.mjs` (7 cases: stable validator, weak/
strong/list If-None-Match 304 with no `next()`, stale tag 200, HEAD, no
ASSETS fallback, content-hash fallback, other paths untouched).

Verified locally on `wrangler pages dev` (port 8788): `GET /` returned
`200`, `Content-Encoding: br`, 27,613 bytes, `ETag: W/"3572c6…"`, no
`Last-Modified`; `If-None-Match: W/"3572c6…"` returned `304` with no body.
Related tests pass: `node --test test/index-etag.test.mjs
test/canonical-redirect.test.mjs test/precompressed-vendor.test.mjs
test/dev-ranges.test.mjs test/load-speed.test.mjs` — 46 pass, 0 fail.

### 2. PMTiles ranges re-downloaded on the 1-minute return — listed, not fixed

On `return1m` the page re-downloaded bytes already fetched on the first visit:

- **typical:** 6 ranges of `/tiles/sheet-1-overview-5952b142838e.pmtiles`
  (median 238,015 B total), then cached; `return1d` downloaded 0 tile bytes.
- **slow4g:** the same 6 sheet-1 ranges plus 6 ranges of
  `/tiles/ground-overview-1822c5abb213.pmtiles` (median 317,090 B total);
  `return1d` downloaded 0 tile bytes.

**Cause:** on an uncontrolled first visit `index.html`'s warm-up merges
adjacent stamped tile ranges into runs (e.g. sheet-1 `bytes=255458-438220` and
`bytes=487575-539130`; ground `bytes=1311557-1360366` and
`bytes=1391499-1418123`) to save round trips (#1113). On a controlled return
visit it asks for exact per-tile ranges. The service worker's range cache
(`sheets-pmtiles-ranges-v1`) keys each entry by the exact `Range` header
(`url?__range=…`), so merged entries cannot satisfy the per-tile requests.
The return visit then downloads and caches the exact ranges, which is why the
1-day return has 12 cached range hits and 0 downloads. Typical happened to get
the ground sub-ranges from Chrome's disk cache (subsets of the cached partial
response); slow4g did not, which is why its 1-minute return is ~77 KB larger.
Fixing this needs overlapping-range matching in the worker cache or warming
exact ranges when the worker is present; left for a follow-up.

### 3. `deploy-manifest.json` fetched twice per visit — listed (by design)

Two requests (median 1,368 B total) on every visit, including returns:
`js/sheets/main.js` and `js/loadlog.js` fetch `/deploy-manifest.json` with
`cache: 'no-store'` to learn the deployed commit. It is unchanged between
deploys but tiny, and caching it would defeat the check. Left as is.

### 4. Unchanged JS / data / fonts / glyphs revalidate with 304s — listed (by design)

Every return makes 34–36 conditional requests (about 18–19 KB of response
headers; ~34 of them after ready, from the service worker's `revalidate`
check; only 2 before ready, `/sw.js` and the bundle check). No bodies are
re-downloaded. This is the cost of unhashed filenames plus
`max-age=0, must-revalidate`; content-hashing modules/data and serving them
immutable would remove the after-ready requests, but they do not delay ready
(the saved copy is served first). Left as is.

### 5. Nothing is cached too long to pick up a deploy

Checked every site response above: HTML, JS, data, fonts, glyphs, vendor CSS,
MapLibre and `sw.js` are all `max-age=0, must-revalidate` or `no-cache` with a
validator, so the next visit sees a deploy. The only long-lived rule is
`/tiles/*.pmtiles`: `max-age=31536000, immutable`, and those filenames carry a
content hash (`sheet-1-overview-5952b142838e.pmtiles`,
`ground-overview-1822c5abb213.pmtiles`), so a deploy produces new URLs rather
than stale bytes. (Cloudflare's external RUM `beacon.min.js` is cached 86400 s;
it is not served by this site.)
