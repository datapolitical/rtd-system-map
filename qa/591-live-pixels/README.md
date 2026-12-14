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
