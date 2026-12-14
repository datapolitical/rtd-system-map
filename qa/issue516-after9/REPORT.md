# PR #629 verify v5 (after9)

Branch `mini/downtown-bus` at pushed HEAD `b86699b` ("test(#629): apex-7 bow fixture reaches the
split branch (job 855 diagnosis)"), checked out as `jobs/871` from that commit. No `npm ci` was
run. No code changes were made; the only new files are in this directory. Tracked build outputs
rewritten by the build (`public/index.html`, `public/og.png`, `public/icons/*`,
`live/src/tiles.json`) were restored to HEAD afterwards — `git status` is clean apart from this
directory.

**Verdict: CLEAN apart from one runner-noise Pages failure. 1658 of 1659 tests pass. Both named
unslivered tests PASS — including the #629-review split-pieces test that FAILED at `dd3cd6b`
(after8). The sole failure is the Pages opening-view test `not ok 861` ("the front page asks at
once for what its opening view needs, and only that"), caused by this runner's poster capture
writing an empty `data-early` into the freshly built `public/index.html`, not by the code and
not by a missing checkout copy.**

## 1) Build

On-hand `public/data` was stale vs HEAD: copied `meta.code` `3a1f5e5…` / `sheets.code` `f385a64…`
did not match HEAD fingerprints `503ed1c…` / `93d0a8f…` (both review commits `c3e5033`/`dd3cd6b`
changed `scripts/lib/sheets.mjs`), and `public/data/live-groups.json`,
`public/tiles/archives.json` and all `*.pmtiles` were absent from the copy. Ran
`npm run build:data` → exit 0 (`build-data.log`). Fresh: `meta.built 2026-12-14T10:57:38.015Z`,
`meta.code`/`sheets.code` now match HEAD exactly, `publish-check` passes ("659 files to
publish"). It rewrote tracked `public/index.html`, `public/og.png`, `public/icons/*`; all
restored to HEAD afterwards.

## 2) Tests — full `npm test` (`test.log`, taken on the fresh build, before restoring)

```
# tests 1659
# pass 1658
# fail 1
# skipped 0
```

Every failure (1):

1. **`not ok 861 - the front page asks at once for what its opening view needs, and only that`**
   (`test/pages.test.mjs:37`, asserted at `:55`):
   `the opening sheet and the ground: actual [] vs expected ['ground', 'sheet-1']`.
   `data-early` in the freshly built `public/index.html` is `{}` (`index-built.html`), so
   `Object.keys(early)` is empty. See §4 — runner noise, reproduced twice, passes on HEAD's index.

### Requested confirmations

| test | file:line | result |
|---|---|---|
| `unslivered slices every split piece from the original street, so later pieces survive (#629 review)` | `test/sheets.test.mjs:2402` | **PASS** (`ok 1448`) — was FAIL at `dd3cd6b` (after8, `not ok 1448`); now passes. The `b4308e9`+`b86699b` apex-7 fixture fixes reach the split branch. Isolated rerun `node --test test/sheets.test.mjs --test-name-pattern=unslivered`: both named tests pass. |
| `unslivered carries a dropped side route only over the stretch it ran beside the kept street (#451)` | `test/sheets.test.mjs:2377` | **PASS** (`ok 1447`) |

Since `dd3cd6b` (after8) only `test/sheets.test.mjs` changed (`git diff dd3cd6b..HEAD`:
test file + after8 evidence; runtime `scripts/`, `public/js/`, `live/` byte-identical), so the
#629-review fix is confirmed by the test it added.

## 3) Pages / pmtiles noise classification

- **Present?** Yes — exactly one Pages failure (`not ok 861`, above). No pmtiles-named test
  failed (`grep pmtiles test.log | grep "not ok"` empty; every pmtiles/tiles test in the suite
  passed, including the zoom-tiles checks).
- **Caused by checkout copy (missing `public/vendor`)? No.** The copy's `public/vendor` was
  present but incomplete (`maplibre-gl.*` + glyphs + fonts; no `pmtiles.mjs`/`fflate.mjs`), and
  the copy lacked `live-groups.json`/`archives.json`/`*.pmtiles`. But `npm run build:data` runs
  `scripts/vendor.mjs` first, regenerating the full vendor set (`pmtiles.mjs`, `fflate.mjs`
  present after the build), and the page test that reads `index.html` does not depend on the
  copy at all. The failure reproduces identically on a second fresh build
  (`build:sheets` rerun, `build-sheets-rerun.log`: same empty `data-early`, same drawing
  fingerprint `17d1db19…`), ruling out a stale-copy artifact.
- **Caused by code? No.** Runtime code is byte-identical to after8 (`dd3cd6b`), where this same
  test passed (`ok 861`, `qa/issue516-after8/test.log:5170`). Control: `test/pages.test.mjs`
  alone on HEAD's committed `index.html` (`data-early={"ground":10,"sheet-1":10}`) passes 13/13
  (`test-pages-headindex.log`, exit 0); on the runner-built index it fails 12/13
  (`test-pages-builtindex.log`). The test and the committed page are consistent; only the
  runner's capture is wrong.
- **Runner cause (scratch diagnostic, `diag.mjs`/`diag.log`):** `scripts/poster.mjs:66-79`
  collects `data-early` from `map.style.tileManagers` where each visible source has tiles at
  exactly one canonical zoom. On this runner both opening sources (`ground`, `sheet-1`) hold
  tiles at zooms {9, 10} (8 ids each), so the `z.size === 1` filter drops both and the recorder
  writes `{}`. The map itself loads fine (`sheetsReady && sheetsMap.loaded()` true, opening
  view `10/39.71929800/-105.00177700` recorded, sketch/og/icons all written). Headless
  Chromium here uses software WebGL (no GPU; "Automatic fallback to software WebGL" warning in
  `diag.log`) and the poster server answers full PMTiles bodies to `Range:` requests
  (16 KB range asked, whole 1.7 MB archive sent, requests aborted) — timing/tile-cache state at
  capture differs from mini, hence the mixed zooms. This is the known Pages-noise family
  (after6/after7 sketch-timings; after8 noted the inverse), here manifesting in `data-early`
  instead of the sketch. It does not affect the shipped page: HEAD's committed `index.html`
  carries the correct `data-early`, and `publish-check` passes on the fresh build.

**Bottom line for #629: the split-pieces fix works (both named tests pass); the one Pages
failure is runner capture noise, not a code fault and not a checkout-copy fault.**

## Files

- `qa/issue516-after9/REPORT.md` (this file), `HEAD.txt`
- `qa/issue516-after9/build-data.log`, `build-sheets-rerun.log`, `index-built.html`
- `qa/issue516-after9/test.log`, `test-pages-builtindex.log`, `test-pages-headindex.log`
- `qa/issue516-after9/diag.log`, `diag.mjs`

No code changes were made or committed. Tracked build outputs (`public/index.html`,
`public/og.png`, `public/icons/*`, `live/src/tiles.json`) are restored to HEAD.
