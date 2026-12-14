# #591: Live and Go judged on pixels

`qa/screen/live.mjs` opens the page with Network, Live or Go and judges the screen by pixels,
not by `queryRenderedFeatures`. It runs against the committed recording of the Live relay,
`qa/screen/fixtures/live-feed.json`: 8 real RTD vehicles and 49 alerts captured from the local
relay at 2026-12-14T09:58:59Z. The recording is labelled `recorded: true` and keeps the
relay's own positions; `nextStops` are points in RTD's `stops.geojson`. Nothing is invented or
moved. `node qa/screen/record-feed.mjs --url http://127.0.0.1:$PORT` records a fresh one; no
`--feed` runs the live relay smoke instead.

The captured set is Network at z10, 12, 14; Live at z10, 12, 14; and Go at z12.5, 14, 15.5,
in light and dark, at 390x844 CSS px, dpr 3, Chromium with the real GPU:

```
node qa/screen/live.mjs --url http://127.0.0.1:8788 --feed
```

All 18 views raise nothing on this worktree. The light and dark runs each printed 9 clean
views, 0 findings, including the two 390x844 Network views here:

- `network/light-12-rider.png` and `network/dark-12-rider.png` - Network at z12 with Live off.

Two label checks were tightened while proving the clean run: a copied pointer layer id with a
drawing suffix is judged like the original, and A/B label passes now blame Live ink only where
it is actually over a letter the labels lost. The tests for both fail on the previous rules.

## Faults the pixel check catches

- `plants/` - the recorded feed, dark, z14 at Union Station. The clean view is `rider.png`
  (with `L.png`/`Z.png` as its body and alert passes). Then one page fault at a time: a
  vehicle moved 30 px (`vehicle-moved-*.png`), a vehicle hidden (`vehicle-missing-*.png`), and
  an alert moved 30 px (`alert-moved-*.png`). Before each plant its ink was within 0.3 px of
  its place; after it was 29.8 px away (or, for the hidden vehicle, no ink within 216 px).
- `z12/rider.png` - an earlier real-relay run before the #622 paint-order fix: station names
  buried under vehicle capsules. It is kept as the proof that a real `live-dominates` fault is
  caught. The current recorded run is clean at the same zoom, and station names now paint
  above vehicle bodies.

## The 524 arrow pin, found and fixed

`524/` is the `p15-524-arrows` screen pin (z16 over Union Station, dark) replayed from the
recorded feed. The recorded downtown A train `20261214_A_A_1` has feed bearing 0° and next stop
`34667` Union Station Track 1, which projects 221° from the vehicle.

- `current-rider.png` / `current-pointer.png` - current code: the pointer is at 221°, toward
  the next stop. The clean pin raised nothing.
- `legacy-feed-bearing-rider.png` / `legacy-feed-bearing-pointer.png` - the old page rule, with
  every arrow drawn on the feed bearing. The same check reports `live-heading-off`: the pointer
  is at 360° but its next stop is 221°, a 138° error (see `legacy-feed-bearing.json`). Nothing
  was moved: only which direction the page called a heading.

`pin524/rider.png` is the earlier pin camera from PR #621, which had no vehicle in the recording
and so could not judge the arrow. The current pin camera keeps that original camera in
`pins.json` as `originalView`.

Everything is Chromium with the real GPU. The full runs' per-view `record.json` files and
captures stay in `qa/.scratch/screen/live-recorded`; the light and dark run logs are
`qa/.scratch/screen/live-{light,dark}.log` (all ignored by git).

## Real-feed smoke and planted faults on the real feed (2026-12-14)

The remaining #591 bullets, on branch `mac/591-live-go-smoke-r2` (ports 8790/8791,
390x844, dpr 3, Chromium): a real-feed smoke run of the same capture set (no `--feed`;
the local relay, 482-485 vehicles and 52 alerts per view), and planted faults judged by
`judgeLive` itself on that feed. Run logs and full captures stay in
`qa/.scratch/screen/live-real2-{dark,light}` and `live-real2-plants-{dark,light}`
(ignored by git); `real/` here holds the pictures read for this section.

Smoke, clean views after the detector fixes below (each theme: Network z10/12/14,
Live z10/12/14, Go z12.5/14/15.5, downtown):

- Dark: Network 0/0/0; Live 5, 2, 5; Go 7, 5, 1 findings - every one `live-heading-off`.
- Light: Network 0/0/0; Live 2, 4, 3; Go 6, 3, 0 - every one `live-heading-off`.

No `live-vehicle-off`, `live-vehicle-extra`, `live-alert-off` or `live-dominates` in either
smoke run. The remaining heading readings concentrate in the Union Station pile and the
z10 dot field, where several tips merge or sit within a pointer's reach of each other and
pixels alone cannot attribute a blob to one vehicle; isolated pointers are still judged
(see the detector fixes). Pictures: `real/network-{light,dark}-12-rider.png`,
`real/live-{dark,light}-14-rider.png`, `real/go-dark-14-rider.png`,
`real/go-light-15_5-rider.png` (the clean Go view), all read at 390x844.

Detector fixes the real feed forced, each with a unit test that fails without it
(`test/screen-live.test.mjs`):

- An alert with `hide: true` (route 8 downtown: `live-places.js` withholds it when no offset
  clears every name) is not judged: there is no mark to place.
- A body blob covering two or more reported centres is merged ink; its centroid judges
  nothing (absence is still judged per vehicle).
- A pointer blob nearer another vehicle, or near-tied with it, is not attributed.

Planted faults on the real feed, z14 dark and light: the detector itself reports at each
plant, judged against the clean drawn reference (true anchors, known ids), never the
planted source. Clean ink was 0.2-0.4 px from its place before each plant.

- `vehicle-moved` (route 38 vehicle 6399, 30 px): `live-vehicle-off` "reported here but
  nothing of it is drawn"; nearest clean blob 0.2 px, after the plant 29.8-29.9 px.
- `vehicle-missing` (same vehicle hidden): `live-vehicle-off`; after the plant no blob
  within 140-158 px.
- `alert-moved` (route ART badge, 30 px): `live-alert-off` "not drawn at its place";
  nearest clean blob 0.2-0.4 px, after the plant 13 px (dark, at the screen edge) and
  55.5 px (light). A withheld alert is never chosen as the plant target.
- `legacy-bearing` (the #524 control): `live-heading-off` reported, as on the recording.

Evidence: `real/plants-dark/` (rider and pass pictures plus the three `*.json` detector
reports) and `real/plants-light/`. The recorded-feed regression with the same code
(`--feed --plants`, dark) is clean (0 findings) with all four plants caught, alert 29.9 px.

Checks: `test/screen-live.test.mjs` 19/19. `npm run check:recall`: nothing worse than
`baseline.json`. Full `npm test`: 1803 tests, 1797 pass, 3 fail (the known front-page
sketch test, and pmtiles-pack/pmtiles-warm on this worktree's missing
`public/vendor/pmtiles.mjs`; neither touches this change), 3 skipped.

## Residual heading readings resolved (2026-12-14, `qa/591-heading-piles/`)

Every remaining `live-heading-off` reading was probed on pixels: in each case the
vehicle's own tip is at its expected place (separate, on bearing, or inside a merged
blob covering that place) and the old nearest-to-centre rule blamed a neighbour's tip
landing on the centre. No drawing fault; the detector now attributes tips by expected
tip place and stands down on merged ink (planted flips still caught on both feeds,
real-feed smoke 0 findings in all 18 views). Evidence and numbers:
[../591-heading-piles/README.md](../591-heading-piles/README.md).
