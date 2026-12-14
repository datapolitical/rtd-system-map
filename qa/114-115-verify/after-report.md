# #114/#115 after-evidence: opening at zoom 10.25 (branch `mac/115-after`)

Capture-runner verification, no map-code changes. Base commit
`47faba1742281ce68d35335c29c5fc16a602fc51` ("qa: #114/#115 before-evidence
on current main"). This branch moves the opening a quarter-step inside the
opening drawing's band: `OPENING_ZOOM = SHEETS[OPENING].zoom + 0.25`
(`public/js/sheets/style.js:94`; opening sheet zoom 10 at `style.js:14`),
i.e. **10.25 where it was exactly 10**. The before-evidence in this folder
(`manifest.json`, `verify-report.md`) measured 10.000 on both phone sizes
at commit `787242a2…`.

Data on disk: `public/data/meta.json` built 2026-12-14 (mini's live-build
copy). No RTD data downloaded, no `npm ci`/`install` (dependencies were
already installed). Tiles recut from that data with `node scripts/tiles.mjs`:
7,791 sheet tiles + 7,733 ground tiles, packed into 24 PMTiles archives,
loose folders retained (`public/tiles/` is gitignored).

## How the pictures were taken

Same method as the previous verify run (`verify-report.md` in this folder):

1. **Default PMTiles probe first.** One plain opening (390×844, dark, no
   query) over `npm run dev`. It came back ground-only — no transit at all,
   0.00% saturated pixels. Reason, as before: the PMTiles archive names
   stamped into the copied `public/index.html` `#poster[data-archives]` at
   mini-build time do not match the recut archives on disk (15 of 24 match;
   e.g. stamped `sheet-1-overview-bd56674efc98.pmtiles` vs current
   `sheet-1-overview-fe366f92a1bd.pmtiles`). The dev server's SPA fallback
   answers the missing archive with HTML, so transit paints nothing while
   ground (whose stamped names still match) renders. The probe PNG was
   discarded (kept only in gitignored scratch); its measured zoom was
   already 10.25, since zoom does not depend on tiles.
2. **Final pass with the loose workaround.** A scratch copy of the
   `qa/161-recheck-b/capture.mjs` harness (gitignored
   `qa/.scratch/capture-after.mjs`, tracked harness untouched) with every
   URL carrying `?tiles=loose`, serving the same recut tiles/style/data as
   loose folders. Servers: `npm run dev` on the assigned `PORT=8790` and
   `npm run dev:live` on `LIVE_PORT=8791`, both started for this job,
   recorded by PID, and stopped by those exact PIDs/process groups before
   finishing. Chromium + software GL (swiftshader), iPhone-14 profile with
   browserName chromium, Live off. 8 shots, all HTTP 200, 0 page errors.
   Sampled saturated pixels 2.55–6.26% (vs 0.00% for the discarded probe),
   so every committed PNG contains transit — the saturation figures are
   the detector control for "not blank".

All 8 PNGs were read personally at full resolution (1170×2532 at
390×844 CSS, 1206×1965 at 402×655 CSS).

## Answers

### (1) Measured opening zoom

Plain visit (no hash), `map.getZoom()`:

| Viewport | Light | Dark |
|---|---|---|
| 390×844 | **10.250** | **10.250** |
| 402×655 | **10.250** | **10.250** |

Centre `[39.7193, -105.00178]` (lat, lon) in all four — identical to the
before-evidence centre. The opening no longer sits on the z10 drawing
boundary; it is a quarter-step inside the sheet-1 band on both sizes and
both themes (previously exactly 10.000 everywhere).

### (2) Union Station full name + A·B·G·N·C·E·W chips at the opening

**Yes, in all four openings** ([open-390x844-light-after.png](open-390x844-light-after.png),
[open-390x844-dark-after.png](open-390x844-dark-after.png),
[open-402x655-light-after.png](open-402x655-light-after.png),
[open-402x655-dark-after.png](open-402x655-dark-after.png)): "Union
Station" in full, with the chips row **A B G N C E W** directly beneath
the name, clear of the linework. The centred z10.25 pair
([union-z10_25-light-after.png](union-z10_25-light-after.png),
[union-z10_25-dark-after.png](union-z10_25-dark-after.png)) shows the
same at the same zoom.

For contrast, at z9 (sheet-0 drawing, below the band) the label is the
abbreviated "Union Stn" with a single B badge on the hub and no chips row
([union-z9-dark-after.png](union-z9-dark-after.png)) — exactly the
sparser drawing the old on-threshold opening could fall into a fraction
of a zoom-out away. At 10.25 that crossing is now 0.875 of zoom below
the opening.

### (3) Lines continuous into the hollow hub

**Yes.** Read at full resolution in the four openings, both z10.25
centred shots, and both z9 shots:

- At the opening / z10.25: every rail line — A (light blue, east), B
  (green) and G (gold) in the northern pack, N (magenta, north-east), W
  (teal, west), C (orange) and E (purple) heading south — runs
  uninterrupted into the hub mark. The hub is the white elongated tick
  with a dark centre slot (hollow/slotted, not a solid disc); lines end
  at its perimeter. No outside break, no detached stub, no black disc,
  no ghosting in either theme.
- At z9: the hub shrinks to a small white convergence mark with the
  green B badge sitting on it; all lines still run continuous into it,
  no black or solid disc.

## Poster build (`node scripts/poster-build.mjs`)

Ran it; it exited 0 and reported `the view:
10.25/39.71929800/-105.00177700`. **Its `public/index.html` changes are
not clean, so `public/index.html` is excluded from this commit** (and all
poster-build changes to tracked files were reverted with
`git checkout -- public/`; `public/data/programs.json` showed no diff).
Beyond `data-view` 10 → 10.25/39.71929800/-105.00177700, the regenerated
`index.html` also:

- restamps 9 of 24 `data-archives` filenames to this worktree's locally
  recut hashes (e.g. `sheet-1-overview-fe366f92a1bd.pmtiles`), which do
  not match the deployed mini build's archives — unrelated stamp churn;
- drops `sheet-1` from `data-early` (`{"ground":10,"sheet-1":10}` →
  `{"ground":10}`) and shrinks `data-ranges` 27 → 12 entries: over the
  poster build's own simple server the stamped sheet archives are absent
  on disk, so the recording is degraded (ground-only early tiles) even
  though the view/zoom recorded correctly;
- changes `data-drawing` (fingerprint) and the `og:image` version hash,
  and rewrites the inline loading sketch;
- churns tracked binaries: `public/og.png`, `public/icons/*`,
  `public/share/*` (card/slide PDFs and map pictures).

A real deploy restamps `index.html` in the same build that cuts its
tiles; committing this local restamp would point the page at archives
that are not the deployed ones. The data-view zoom itself (10.25) is
confirmed by the measured openings above.

## Outputs

- `qa/114-115-verify/open-390x844-{light,dark}-after.png`,
  `open-402x655-{light,dark}-after.png` — plain-visit openings.
- `qa/114-115-verify/union-z9-{light,dark}-after.png`,
  `union-z10_25-{light,dark}-after.png` — Union Station centred.
- This file: `qa/114-115-verify/after-report.md`.

Not verified here: the default PMTiles transport on a correctly stamped
build (locally blocked by the stale poster stamp, unrelated to the
questions above); union continuity at z9.25–10.5 grid points other than
z9/z10.25 (not in this run's capture list; the before run's grid stands);
any place beyond the opening and Union Station. Pre-existing residuals
visible in these frames but outside this run's questions (e.g. EDGEWATER
crossed by the dashed W line, south pack exiting under the Key button at
402×655) are unchanged from the before-evidence and not re-judged here.
