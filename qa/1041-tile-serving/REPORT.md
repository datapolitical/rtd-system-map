# #1041 — tiles serve after a fresh `build:sheets`

The map is served from `public/tiles/archives.json` and the content-hashed
`.pmtiles` archives it names. `wrangler pages dev` (like Pages) answers a
missing path with the front page and HTTP 200, so a tile rebuild used to leave
a window that returned HTML for the manifest or an archive.

## Changes

- `scripts/pack-tiles.mjs`: `packTiles` writes new archives beside the old
  ones, atomically renames `archives.json` into place, and only then removes
  archives the new manifest dropped. It refuses to pack when no loose tile
  folders exist, so a second pack cannot empty a packed build.
- `scripts/tiles.mjs`: clears only loose folders instead of removing
  `public/tiles`, keeping the previous complete manifest/archives served
  until the new manifest swaps in.
- `scripts/lib/tile-zooms.mjs`: `tileZoomProblems`/`staleTiles` read zoom
  coverage from `archives.json` for a packed build, so a fresh packed build
  is not treated as stale; corrupt manifests fail loudly instead of falling
  back to loose folders.
- `scripts/dev.mjs`: skips the recut for a fresh packed build, refuses to
  serve unless the manifest and every archive it names are valid, verifies
  `/tiles/archives.json` over HTTP parses with archives, and exits 1 on
  refusal.
- `scripts/prepare-page.mjs`: throws on corrupt `archives.json` JSON instead
  of leaving a stale `#poster` stamp. `scripts/job-prepare.sh` checks the
  manifest after `build:data`.
- `qa/README.md` and `qa/955-boxes/job-capture.sh`: documented preamble runs
  `node scripts/dev.mjs` directly (so TERM reaches wrangler), traps TERM+wait
  for a clean stop, and waits for `/tiles/archives.json` to parse with
  archives instead of checking only `/`.
- `qa/lib/page-errors.mjs`, `qa/955-boxes/capture-zooms.mjs`,
  `qa/955-boxes/capture.mjs`, `qa/screen/run.mjs`: captures print full console
  error text, arguments, and source location.
- `qa/screen/capture.mjs`, `qa/screen/measure.mjs`,
  `qa/checks/lowzoom-names.spec.mjs`: `drawingOnScreen` renamed to
  `drawingSheet`, documented as the sheet id (0 = regional overview), not a
  feature count. `measure.mjs` still reads old `drawingOnScreen` captures.

Decision record: `docs/decisions/2026-12-20-1041-atomic-tile-serving.md`.

## Red/green test

`test/pmtiles-pack.test.mjs`: "packTiles swaps archives.json atomically and
removes only archives the new manifest drops" polls the manifest and every
archive it names while `packTiles` rewrites the build.

- Red: with `scripts/pack-tiles.mjs` from the parent commit, the test fails
  with `no reader saw a missing/invalid manifest or archive`.
- Green: with this change, the test passes (`# tests 1, # pass 1, # fail 0`).

`test/tile-zooms-check.test.mjs` also covers packed builds not being stale,
packed manifest zoom loss being stale, corrupt manifests rejected, and
`scripts/dev.mjs` parsing and checking the manifest before wrangler starts.

## Fresh build and both-theme capture

Ran `npm run build:sheets` from scratch on 2026-12-21. It completed with exit
0 and reported `Cut 7778 sheet tiles and unpacked 7733 ground tiles into
public/tiles; packed 15503 tiles into 24 PMTiles archives`. Afterward
`public/tiles` held only `archives.json` and its 24 archives, `staleTiles`
reported `{ stale: false, problems: [] }`, `tileZoomProblems` was empty and
`pmtilesProblems` was empty.

Served through the documented job preamble (exact `qa/README.md` block, with
`bash scripts/job-prepare.sh` and `node scripts/dev.mjs`), then ran:

```sh
node qa/955-boxes/capture-zooms.mjs \
  --out ../1041-tile-serving/after \
  --only union-z13,union-z16,broadway-z14
```

The preamble waited for `/tiles/archives.json` to parse, the dev log showed no
recut, all 6 captures passed (transit asserted > 0), and after exit the trap
left port 8788 closed.

| View | Theme | Transit features | Errors |
|---|---|---:|---:|
| union-z13 | light | 1238 | 0 |
| union-z13 | dark | 1148 | 0 |
| union-z16 | light | 92 | 0 |
| union-z16 | dark | 89 | 0 |
| broadway-z14 | light | 288 | 0 |
| broadway-z14 | dark | 257 | 0 |

PNGs were inspected directly: `union-z13` light/dark show the complete
downtown network, labels and ground; `union-z16` light shows the Union Station
concourse and routes; `broadway-z14` dark shows the I-25/Broadway routes and
labels. The `union-z16` and `broadway-z14` counts match the committed #955
baseline exactly.

## Captures

- `after/`: fresh `build:sheets` build served through the documented preamble;
  packed archives, 390x844 Chromium, light and dark, with `manifest.json`.
- `before/`: the same four cameras from the committed prior build
  (`qa/955-boxes/after/`, #955), copied for before/after comparison. No
  drawing code changed in #1041; the visual check confirms the fresh packed
  build still renders the same map.
