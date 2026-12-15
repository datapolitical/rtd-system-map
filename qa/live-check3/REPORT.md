# Quick live check — https://map.chrisfnicholson.com (job 1319, mac/live-check3)

Fetched live 2026-12-15 ~15:16–15:19 UTC (consolidated snapshot
`qa/live-check3/live-values.json`: `fetched_at_utc` 2026-12-15T15:18:12.903405Z).
Read-only: no code changes, no deploys, no local servers started (nothing to
stop; ports 8788/8789 unused). Fetcher: `qa/live-check3/fetch_live.py`
(browser User-Agent; Cloudflare returns 403 to the default Python UA).

## deploy-manifest.json

`GET /deploy-manifest.json` → 200, 180 bytes,
ETag `"c4480aae6c0dbe278dd661334ae268eb"` (unchanged on re-fetch at the end
of the check):

```json
{
  "commit": "a0bbd35522dc2dec271af7ddedd80aa1d791f389",
  "branch": "main",
  "dirty": true,
  "built": "2026-12-15T13:56:38.111Z",
  "deployed": "2026-12-15T14:18:52.277795Z"
}
```

- commit: `a0bbd35522dc2dec271af7ddedd80aa1d791f389`
- branch: `main`
- dirty: `true`
- built: `2026-12-15T13:56:38.111Z`
- deployed: `2026-12-15T14:18:52.277795Z`

## Live vs locally visible origin/main

`git log origin/main -1` in this worktree:

```
94fe54a900dd7fd101ee34b3550fcfc09e54f799 2026-12-15 06:14:42 -0700 qa(331): endpoint bands z8.15/16.6 evaluated, endpoints OK (#331) (#757)
```

Live commit locally:

```
a0bbd35522dc2dec271af7ddedd80aa1d791f389 2026-12-15 06:31:00 -0700 #229 Make the repository friendly to outside contributors (roadmap) (#755)
```

Counts:

- `git rev-list --count <live>..origin/main` = **0** — live is **0 commits
  behind** the locally visible `origin/main`.
- `git rev-list --count origin/main..<live>` = **3** — live is 3 commits
  *ahead* of that ref; merge-base(live, origin/main) is the origin/main head
  itself (`94fe54a900dd7fd101ee34b3550fcfc09e54f799`).
- The 3: `e7ef8cd6 qa: verify PRs #752, #753, #755 ready to merge — all pass
  scoped tests (#758)`, `7f83765b docs(journeys): record exact P5 blocker on
  #333 (#760)`, `a0bbd355 #229 Make the repository friendly to outside
  contributors (roadmap) (#755)`.

Caveat: the locally visible `origin/main` ref is stale relative to commits
present in this worktree — worktree HEAD `82de62122660f5d2ce52776add3a033126186ce3`
is 10 commits ahead of that `origin/main` (and 7 ahead of live). The counts
above are exactly against `origin/main` as instructed, not against HEAD.

## Live index.html stamps

`GET /` and `GET /index.html` → 200 each, 96,747 bytes each, byte-identical
(SHA-256 `9cd922cc5a0cc107ffedb535792cec1c940c09411b778553f06377152b04c066`
for both). "Decoded" = HTML-unescaped attribute value (`&quot;` → `"`),
then JSON-parsed where applicable.

| stamp | raw attr length | decoded length | count / value |
|---|---:|---:|---|
| `data-ranges` | 2,641 | **2,161** | 24 keys: `ground` 12, **`sheet-1` 12** |
| `data-early` | 46 | **26** | `{"ground":10,"sheet-1":10}` — 2 entries |
| `data-archives` | 4,798 | **2,798** | 24 archives |

For context, the other `#poster` stamps on the same element:
`data-view` 31/31 (`10.25/39.74593199/-105.00177700`), `data-drawing` 64/64
(`4ec0c242a25300df60058d5ae42c6decd830b68872f4804a0c57a88f1762f0af`),
`data-ground` 18/18 (`20261122_124456_pt`).

`data-ranges` sheet-1 keys (12, all zoom 10, x 211–214, y 387–389):
`/tiles/sheet-1/10/{211,212,213,214}/{387,388,389}.pbf`, each pointing at
`sheet-1-overview-a0cab914173f.pmtiles`. Full decoded values are in
`live-values.json`.

## Vendor br size

- **Vendor brotli size = 245,431 bytes**, as the raw asset and through the
  middleware:
  - `GET /vendor/maplibre-gl.mjs.br` → 200, `Content-Length: 245431`,
    245,431 bytes, ETag `"3bf4ba2190e40c25d3248ddc4b996dbd"`,
    SHA-256 `76fe8331f0c0922717f13c4ec6e1c7c0163abe7dbbba67f271c8f816156d040a`.
  - `GET /vendor/maplibre-gl.mjs?cb=live-check-1319` with
    `Accept-Encoding: br` → 200, `Content-Encoding: br`,
    `Content-Length: 245431`, same ETag and SHA-256 as the `.br` asset
    (also seen with `?cb=1319a` and `?x=999`, `cf-cache-status: MISS`).
    This is the q11 precompressed body `functions/_middleware.js` serves.
- **Edge-cache anomaly on the plain URL:** `GET /vendor/maplibre-gl.mjs`
  *without* a query string, with `Accept-Encoding: br` (also `br, gzip`,
  `gzip, deflate, br, zstd` with a Safari UA, over HTTP/1.1 and HTTP/2, via
  curl and Python), repeatedly returned 1,106,041 identity bytes (the plain
  file, SHA-256 `01590c9875ea5bb0e8cdc534479f607f7d1695ca5debbccaf730edf5fa5f39e5`),
  no `Content-Encoding`, `cf-cache-status: REVALIDATED`, but with the
  middleware's `Cache-Control: … no-transform`, `Vary: Accept-Encoding` and
  strong ETag. I.e. the origin/middleware produces the correct 245,431-byte
  br body, but the plain-URL edge cache currently serves the identity variant.

## Outputs

- `qa/live-check3/REPORT.md` — this report
- `qa/live-check3/live-values.json` — consolidated fetch snapshot (manifest,
  both index URLs with all stamps decoded, four vendor fetch variants)
- `qa/live-check3/fetch_live.py` — the read-only fetcher used

Nothing failed except the noted plain-URL vendor cache behaviour (the
brotli body itself is correct when fetched with a cache-busting query or as
the `.br` asset). No servers started, nothing deployed, uploaded or pushed.
