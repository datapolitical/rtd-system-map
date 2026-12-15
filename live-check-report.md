# Live site check — https://map.chrisfnicholson.com

Checked 2026-12-15T10:43Z (server `date:` headers 10:43:10–10:43:40 GMT).
No code changes, no deploys. No local servers were started, so no PIDs to stop on PORT=8788 / LIVE_PORT=8789.

## deploy-manifest.json

`GET https://map.chrisfnicholson.com/deploy-manifest.json` → HTTP 200, `content-length: 177`, `etag: "f4e93c64059b37fffc614ddd0f3c4856"`

```json
{
  "commit": "9d6884245c2fdef5e754ef99283bd8707cdbf449",
  "branch": "main",
  "dirty": true,
  "built": "2026-12-15T10:11:29.163Z",
  "deployed": "2026-12-15T10:29:16.309Z"
}
```

- commit: `9d6884245c2fdef5e754ef99283bd8707cdbf449`
- dirty: `true`
- deployed: `2026-12-15T10:29:16.309Z`
- built: `2026-12-15T10:11:29.163Z`
- branch: `main`

## Live index.html stamps

`GET https://map.chrisfnicholson.com/` → HTTP 200, **94,064 bytes**.
Three repeat fetches identical: MD5 `1047f9f41a0b842137a7e331f653a936`, 94064 bytes each.

Lengths below: raw attribute length (between quotes) and HTML-unescaped ("decoded", i.e. `element.dataset.*`) length, plus JSON-parsed entries.

- `data-ranges="{}"`
  - raw length: **2**
  - decoded (HTML-unescaped) length: **2** chars (`{}`)
  - JSON parsed: dict, **0 entries**
  - `sheet-1` present in data-ranges: **No** (0 keys; decoded text contains no `sheet-1`)
- `data-early="{}"`
  - raw length: **2**
  - decoded length: **2** chars (`{}`)
  - JSON parsed: dict, **0 entries** (no `ground`, no `sheet-1`)
- `data-archives="[...24 entries...]"`
  - raw length: **4798**
  - decoded (HTML-unescaped) length: **2798** chars
  - JSON parsed: list, **24 entries**
  - `sheet-1` present in data-archives: **Yes** — 1 entry:
    `{"file":"sheet-1-overview-86f6231194e2.pmtiles","family":"sheet-1","band":"overview","minZoom":9,"maxZoom":10}`
  - Whole-file substring `sheet-1` count: 4 (2 standalone `sheet-1` in the entry above's file+family, 2 as part of `sheet-1.5`)
  - Families in the 24: ground 6, routes-0 1, routes-1 1, routes-1.5 1, routes-2 2, routes-2.5 1, routes-3 1, routes-3.5 1, routes-4 1, sheet-0 1, sheet-1 1, sheet-1.5 1, sheet-2 2, sheet-2.5 1, sheet-3 1, sheet-3.5 1, sheet-4 1

## maplibre-gl.mjs headers / size

URL (as referenced by live index.html): `https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs`

Plain `curl -I https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs`:

- HTTP/2 200
- `content-type: application/javascript`
- `etag: W/"b76d526801d442a116d4059b87383c4b"`
- `vary: accept-encoding`
- `cf-cache-status: REVALIDATED`
- **No `content-encoding` header** on the plain `curl -I`
- **No `content-length` header**

With brotli offered:

- `curl -I -H 'Accept-Encoding: br' ...` → **`content-encoding: br`** present (still no `content-length`)
- `curl -I -H 'Accept-Encoding: gzip, br' ...` → `content-encoding: br`
- `curl -I -H 'Accept-Encoding: gzip' ...` (GET) → `content-encoding: gzip`

GET body sizes (`curl -s -o ... -w %{size_download}`):

- plain/no Accept-Encoding: **1,106,041 bytes**, HTTP 200
- `Accept-Encoding: br`: **306,126 bytes**, `content-encoding: br`
- `Accept-Encoding: gzip`: **299,958 bytes**, `content-encoding: gzip`

So: yes, br is served when the client offers it — 306,126 bytes on the wire vs 1,106,041 unencoded; a plain `curl -I` without Accept-Encoding shows neither `content-encoding` nor `content-length`.
