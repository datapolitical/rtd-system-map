# Browser nightly spot-check on current main (job 1497, 2026-12-15)

Branch `mac/nightly-spot`, base `d3a82b48847567773ba774dff5517f68da59c75c`
(current main at job start). Own-build browser nightly only
(`--skip-data`): **5 fault groups, 37 instances-counted, 35 views,
0 view errors, 495 s, peak 1819 MB, pack 1.9 MB**, no `FAILED:` families
(`data: skipped`, `browser: ok`).

## Verdict vs the findings store

The store file itself (`~/rtd-screen/findings.json`, per
`qa/screen/nightly-after.sh`) does **not exist on this Mac** — it lives
with the mini coordinator — so the definitive
`findings-list.mjs` night() classification must be run there on
`nightly-results/nightly.json` (committed here, ready for
`qa/screen/nightly-after.sh`). Locally I compared every group against
(1) the task's store description (151 groups; only open = 3 stations),
(2) `qa/screen/baseline-data.json`, and (3) the repo-visible record
(decision docs + capture `info.json`s, 68 group ids scanned).

| group id | key | count | classification |
|---|---|---:|---|
| `99ee25415814` | `label-covered\|LB-02\|letter-chip:?@39.58,-105.02` | 1 | **candidate NEW** — see below |
| `00d688b644e5` | `label-under-control\|UI-01\|name:?@39.74,-105.00` | 1 | known **quiet** (next3k decision, `docs/decisions/2026-12-15-next3k-adjudication.md`); not new |
| `3b557209d969` | `name-missing\|ST-NAME\|station#251` | 6 | known **open** needs-Chris station — not new |
| `43020daf8dc4` | `name-missing\|ST-NAME\|station#86` | 11 | known **open** needs-Chris station — not new |
| `5ab2a1f26277` | `name-missing\|ST-NAME\|station#87` | 18 | known **open** needs-Chris station — not new |

All 5 groups are `baselined: false` against `baseline-data.json`
(72 data instance keys; browser instances do not match that baseline),
so the baseline does not explain any of them.

### Candidate NEW: `99ee25415814`

- Key: `label-covered|LB-02|letter-chip:?@39.58,-105.02`
- One instance: drawing 0, dark, view `shot-3`
  (`9.36/39.79534/-105.01159`); 89.5% of the chip's pixels covered
  (rail over 54.1% of covered pixels, bus 45.9%), threshold
  `lost: 0.2`; decision cited: 2026-11-06 "no name covers a line".
- Crop: `nightly-results/crops/99ee25415814.png` (read directly: white
  letter-chip disc with the orange rail line drawn over it).
- Not found by id or target coordinate anywhere in the repo record
  (decision docs, capture infos, git history `-S` search), unlike the
  other four groups. If the mini store holds it as **quiet**, tonight's
  `findings-list` will suppress it; if **closed**, `night()` treats a
  reappearance as fresh anyway. Nothing was quieted here.

No other NEW fault keys. In particular the three open station groups
are exactly the store's described open set, with unchanged keys.

## Method (own-build, loose, transit>0 gate)

1. `npm run job:prepare` — reused the on-disk own-build
   (`public/data/directory.json` + PMTiles present); no dependencies
   installed (`npm ci`/`npm install` not run).
2. Servers on the assigned ports only: `PORT=8788 npm run dev` and
   `LIVE_PORT=8789 npm run dev:live`, wrapper PIDs 35935 / 35939
   (descendant trees recorded in the job log). `dev` recut loose tiles
   first: `Cut 7791 sheet tiles and unpacked 7733 ground tiles`.
3. **Gate (packed mode FAIL, loose mode PASS):** first probe against
   wrangler-packed PMTiles drew ground only — `transitFeats=0` at
   Union z12.5 light/dark and downtown z10 (screenshots read; tile
   bodies were protobuf, so this is the known local wrangler
   range-response defect, cf. `qa/597-routenumbers/capture.mjs`).
   With the page's own `?tiles=loose` switch over the recut loose
   tiles the same views pass: Union z12.5 light `transitFeats=1367`,
   dark `1266`, downtown z10 `2480` — all > 0 (gate screenshots in
   `qa/nightly-spot1497/gate/`). `curl` of a loose tile confirmed
   `application/x-protobuf` `_geojsonTileLayer` bytes, not SPA-fallback HTML.
4. Run: `npm run check:nightly -- --skip-data --url http://127.0.0.1:8788 --out qa/.scratch/screen/nightly1497`
   (script exists: `check:nightly` -> `qa/screen/nightly.mjs`).
   One temporary, **reverted-before-commit** change appended
   `&tiles=loose` to the view URL in `qa/screen/capture.mjs:35` so the
   browser stage used loose tiles; no detector, threshold or pin was
   touched, and `git status` is clean of it in this commit.
   Full log: `qa/nightly-spot1497/nightly.log`.
5. Servers stopped by their exact recorded PIDs (root TERM propagated
   to both wrangler trees); ports 8788/8789 verified free afterwards.
   Nothing was quieted, no thresholds changed, nothing pushed.

## Files committed

- `nightly-results/` — the nightly pack exactly as `nightly-job.md`
  specifies: `nightly.json`, `summary.json`, `report.html`,
  `crops/<group-id>.png` (worst instance per group, 5 crops).
- `qa/nightly-spot1497/REPORT.md` (this file), `nightly.log`,
  `gate/info.json` + gate screenshots.

## Caveats

- `--skip-data`: no-browser (data) families were not run, by the task's
  instruction; the 151-group store also holds data-family groups this
  spot-check cannot see.
- Own-build loose tiles are the same tiles pre-pack from the same
  on-disk data (`public/data` copy of mini's live build, recut by
  `dev`); packed-vs-loose serving is a local wrangler defect, not a
  map difference — but stated plainly: this run is loose-mode evidence.
- Store comparison is repo-record reconstruction (above); the mini
  store's `findings-list` night() on the committed pack is the
  authoritative final classification, in particular for
  `99ee25415814`.
