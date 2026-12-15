# Live check — https://map.chrisfnicholson.com (job 1305, mac/live-check2)

Checked live on 2026-12-15, fetched 14:36–14:38 UTC (consolidated snapshot
`live-values.json`: 2026-12-15T14:38:05Z; worker `.mjs` br re-fetched after).
No code changes, no deploys. No local servers were started — captures were
made directly against the live site, so ports 8790/8791 were unused and
there are no PIDs to stop. Capture script: `qa/live-check2/capture.mjs`
(390×844 Chromium, `deviceScaleFactor: 2`, theme via `?theme=` +
`colorScheme`, following `qa/347-hop/capture.mjs`).

## deploy-manifest.json

`GET /deploy-manifest.json` → 200, 180 bytes, ETag
`"c4480aae6c0dbe278dd661334ae268eb"`:

```json
{
  "commit": "a0bbd35522dc2dec271af7ddedd80aa1d791f389",
  "branch": "main",
  "dirty": true,
  "built": "2026-12-15T13:56:38.111Z",
  "deployed": "2026-12-15T14:18:52.277795Z"
}
```

Note: this worktree's base is `61844c03` ("#347 Boulder: the HOP is not in
RTD's data; decide whether and how to add it (#763)"), whose parent is the
live commit `a0bbd355`. So live is one commit behind this worktree's HEAD.

## Live index.html stamps

`GET /index.html` → 200, 96,747 bytes (96,732 chars). `/` and `/index.html`
returned byte-identical bodies.

| stamp | attr length | decoded length | value / count |
|---|---:|---:|---|
| `data-view` | 31 | 31 | `10.25/39.74593199/-105.00177700` |
| `data-drawing` | 64 | 64 | `4ec0c242a25300df60058d5ae42c6decd830b68872f4804a0c57a88f1762f0af` |
| `data-ground` | 18 | 18 | `20261122_124456_pt` |
| `data-early` | 46 | 26 | `{"ground":10,"sheet-1":10}` — 2 entries |
| `data-ranges` | 2,641 | 2,161 | 24 keys: `ground` 12, `sheet-1` 12 (**sheet-1 count = 12**) |
| `data-archives` | 4,798 | 2,798 | 24 archives (for context) |

`data-ranges` sheet-1 keys (all zoom 10, x 211–214, y 387–389):

```
/tiles/sheet-1/10/211/387.pbf  /tiles/sheet-1/10/211/388.pbf  /tiles/sheet-1/10/211/389.pbf
/tiles/sheet-1/10/212/387.pbf  /tiles/sheet-1/10/212/388.pbf  /tiles/sheet-1/10/212/389.pbf
/tiles/sheet-1/10/213/387.pbf  /tiles/sheet-1/10/213/388.pbf  /tiles/sheet-1/10/213/389.pbf
/tiles/sheet-1/10/214/387.pbf  /tiles/sheet-1/10/214/388.pbf  /tiles/sheet-1/10/214/389.pbf
```

"Decoded" = HTML-unescaped attribute value (`&quot;` → `"`), then JSON-parsed.

## Vendor br size

- `/vendor/maplibre-gl.mjs.br` → 200, **245,431 bytes** wire length
  (`Content-Length: 245431`, ETag `"3bf4ba2190e40c25d3248ddc4b996dbd"`).
  This matches this worktree's `public/vendor/maplibre-gl.mjs.br` (245,431).
- `/vendor/maplibre-gl.mjs` plain → 1,106,041 bytes. Even with
  `Accept-Encoding: br` it was served with no `Content-Encoding` at the same
  1,106,041 bytes (the `.br` sibling above is the precompressed form).
- For context, other vendor files under `Accept-Encoding: br`:
  `maplibre-gl.css` 9,637 (plain 71,596), `fflate.mjs` 23,570 (plain 90,922),
  `pmtiles.mjs` 5,646 (plain 14,888), `maplibre-gl-worker.mjs` 156,744
  (plain 550,754; worker br verified 156,744 on three repeat fetches).

## directory.json — HOP tier (live)

`GET /data/directory.json` → 200, 71,317 bytes, 119 routes, 77 stations.
Route at index 110:

```json
{"route": "HOP", "aliases": ["HOPCW", "HOPCCW"], "name": "HOP", "mode": "bus",
 "tier": "frequent", "color": null, "wk": 12, "sa": 15, "su": 23,
 "wk_trips": 134, "sa_trips": 112, "su_trips": 76, "wk_first": "07:00",
 "wk_last": "21:22", "wk_am": 12, "wk_pm": 12, "wk_eve": 22,
 "url": "https://bouldercolorado.gov/services/hop-bus",
 "operator": "Via Mobility Services", "agency": "City of Boulder",
 "urlText": "The HOP on the City of Boulder’s site",
 "bbox": [-105.28382, 40.00547, -105.25141, 40.02369], "goes": []}
```

**HOP `tier` on live = `frequent`** (the local copy in
`public/data/directory.json` has the identical HOP entry).

## Captures (390×844, read as PNGs)

All PNGs are 780×1688 px (CSS viewport 390×844 at `deviceScaleFactor: 2`),
`sheetsReady` true, 0 page/console errors in every capture
(`views.json`).

| file | URL | measured zoom / centre | theme attr | bytes |
|---|---|---|---|---:|
| `opening-light.png` | `/?theme=light` | 10.25 / [-105.001777, 39.745932] | light | 419,957 |
| `opening-dark.png` | `/?theme=dark` | 10.25 / [-105.001777, 39.745932] | dark | 381,676 |
| `hop-boulder-downtown-12.5-light.png` | `/?theme=light#12.5/40.016/-105.268` | 12.5 / [-105.268, 40.016] | light | 200,299 |

What the PNGs show:

- **Opening light:** the Denver opening view centred on Union Station —
  search bar and Network/Live/Go pill at top, rail lines A/B/C/E/G/N/T/W and
  the dashed FF line, station labels (Westminster, Thornton, Lakewood,
  Alameda, I-25/Broadway, Evans, Englewood, Littleton/Downtown, Southmoor),
  Key pill and zoom controls, and the footer attribution
  "Unofficial. Data: RTD · OpenStreetMap · OpenFreeMap · City of Boulder HOP
  (Via Mobility Services) · Details". Fully rendered, no blank tiles.
- **Opening dark:** identical geometry and labels on the dark ground
  (`#0e141d` family), brighter line colours, sun icon in the theme toggle.
  Fully rendered, no blank tiles.
- **HOP Boulder downtown, z12.5, light:** Boulder streets at z12.5 with FF
  in maroon (vertical street at right and diagonal to the south-west) and
  HOP drawn as thin blue street lines forming the downtown loop segments.
  "HOP" appears twice: standalone on the west–east segment left of centre,
  and in the vertical list `205, AB, BOLT, FF, HOP` on the north–south
  street right of centre. Also visible: `204`, `208`, `NB`, `Bound`, `JUMP`.
  No HOP chip/lozenge at this zoom — it is labelled as street text, and its
  line weight at 12.5 is the thin street weight, not the heavier FF weight.

## Local copy vs live (context only)

This worktree's `public/index.html` has stamp *lengths* identical to live
(`data-ranges` decoded 2,161 / 24 keys / sheet-1 12; `data-early` decoded
26 / 2 entries), but the content differs: local `data-drawing` is
`f33c37acfead2f9a7df33716ebc0db269d33306916026398f3bf4340e5331e9e` and local
sheet-1 overview archive is `sheet-1-overview-43a6117c994a.pmtiles`, versus
live `4ec0c242…` / `sheet-1-overview-a0cab914173f.pmtiles`. Lengths match
because the differing fields are same-length hashes. Vendor `.br` size and
the HOP directory entry are the same locally and live (above).

## Outputs

- `qa/live-check2/REPORT.md` — this report
- `qa/live-check2/capture.mjs` — capture script
- `qa/live-check2/views.json` — per-capture zoom/centre/theme/errors
- `qa/live-check2/live-values.json` — consolidated live fetch snapshot
- `qa/live-check2/opening-light.png`, `opening-dark.png`,
  `hop-boulder-downtown-12.5-light.png`
- Scratch copies also in `qa/.scratch/live-check2/` (git-ignored).

Nothing failed. No servers started (live-site captures only), nothing deployed.
