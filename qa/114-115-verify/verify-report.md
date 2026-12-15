# #161 recheck-b verify run (branch `mac/114-115-verify2`)

Capture-runner verification at commit
`787242a2e6b9d6b3db579e8fa03d0220db374681` ("Draw the City of Boulder HOP
through a general extra-feed parser"). No map code changed. Data on disk:
`public/data/meta.json` built 2026-12-14 (mini's live-build copy; GTFS
Sep26-37484-25-26-20261211-135420, weekday 2026-12-14). No RTD data
downloaded. Tiles recut from that data with `node scripts/tiles.mjs`
(7,791 sheet + 7,733 ground tiles, 24 PMTiles archives; loose folders
retained by the pack step). Server: the capture harness's own
`wrangler pages dev` on the assigned port 8788, stopped by its process
group on exit (port verified free afterwards; nothing left running).

## How the pictures were taken (read this before trusting them)

1. First pass: `node qa/161-recheck-b/capture.mjs` as-is (default PMTiles
   transport). **All 37 shots came back ground-only** (0.00% saturated
   pixels, vs 2.9–6.5% in the previously committed shots). Discarded.
2. Diagnosis (scratch probe, gitignored `qa/.scratch/probe.mjs`): over
   wrangler dev the page requests `sheet-1-overview-bd56674efc98.pmtiles`
   — the archive name stamped into the copied `public/index.html`
   `#poster[data-archives]` at mini-build time (`scripts/poster.mjs`).
   That file does not exist in the recut tiles (current:
   `sheet-1-overview-fe366f92a1bd.pmtiles`); the SPA fallback answers
   HTML with 200, PMTiles parsing fails (8 console errors), transit
   paints nothing. Ground stamped names still match current archives,
   which is why ground rendered. A `?tiles=loose` probe at the same view
   rendered transit normally (4.92% saturated). The stamp/tiles mismatch
   is a local built-artifact inconsistency in this copied worktree (a
   real deploy restamps `index.html` in the same build as the tiles);
   the tile *transport* itself works (ground range reads succeed).
3. Final pass: a scratch copy of `capture.mjs` (gitignored
   `qa/.scratch/capture-loose.mjs`) identical except every URL carries
   `?tiles=loose`, serving the same recut tiles/style/data as folders.
   Tracked `capture.mjs` untouched. `manifest.json` URLs show the query;
   `commit` field is `787242a2…`. 37 shots, 0 page errors.

## Answers

### (1) Measured opening zoom

Plain visit (no hash), `map.getZoom()` per `manifest.json`:

| Viewport | Light | Dark |
|---|---|---|
| 390×844 | **10.000** | **10.000** |
| 402×655 | **10.000** | **10.000** |

Centre `[39.71929, -105.00179]` in all four. The opening lands **exactly
on zoom 10** — the same threshold-straddle finding as the previous
recheck (`REPORT.md`, #115). Both sizes agree; neither sits off the
threshold.

### (2) Rail lines continuous into the Union hub, z9–10.5

Read personally at full resolution (required six + four theme
counterparts): every rail line — A (light blue), B (green), G (orange),
N (magenta), W (teal), C (orange), E (purple), T (red), R (lime) — runs
uninterrupted into the hub mark. No outside break, no detached stub,
no ghosting at any read point.

| Zoom | Light | Dark |
|---|---|---|
| 9 | yes | yes |
| 9.25 | captured, not read | captured, not read |
| 9.5 | yes | yes |
| 9.75 | captured, not read | captured, not read |
| 10 | yes (also both openings) | yes (also both openings) |
| 10.25 | yes | yes |
| 10.5 | captured, not read | captured, not read |

"Captured, not read" shots contain transit (sampled saturated pixels
2.95–5.76%) but were not visually inspected in this run; no continuity
verdict is claimed for them beyond presence.

### (3) Hub: hollow ring, not solid disc

Yes — hollow/slotted, not a solid disc. At z10, z10.25 and both
openings the hub is a white elongated bar with a dark central slot, in
both themes; rail lines end at its perimeter. At z9/z9.5 it shrinks to
a small white convergence mark (the green B badge sits on it at z9.5);
no black or solid disc appears at any read zoom.

### (4) Blank / ground-only captures

None in the committed set: all 37 PNGs contain transit (sampled
saturated pixels 0.72–8.03%; read shots confirm visually).
`zoom-probe-dark.png` renders the opening view at zoom 10 (the `/zoom/`
fallback), not a blank. The discarded first pass (see above) was
37/37 ground-only for the stale-stamp reason; its manifest was kept
only in gitignored scratch, not committed.

## Outputs

- `qa/161-recheck-b/*.png` — 37 recaptures (this run overwrote the
  previous job's shots at the same paths).
- `qa/161-recheck-b/manifest.json` — per-shot status/measured
  zoom+centre, `commit: 787242a2…`.
- This file: `qa/161-recheck-b/verify-report.md`.

Not verified here: PMTiles default transport on a correctly stamped
build (locally blocked by the stale poster stamp, unrelated to the
questions above); z9.25/z9.75/z10.5 continuity by eye (captured only);
any place/zoom beyond the six required shots plus counterparts.
