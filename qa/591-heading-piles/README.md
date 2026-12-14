# #591 residual: live-heading-off readings in dense vehicle piles

PR #689 left `live-heading-off` readings on the real feed in the Union Station pile and the
z10 dot field, where several tips merge or sit within a pointer's reach of each other. This
folder is the verdict on each kind of reading, by pixels. **Every probed reading was the
detector misattributing a neighbour's or a merged tip. No drawing fault was found, so no
production code changed: vehicles stay at their true positions (they were never moved or
hidden — only the detector's attribution changed).**

## How each reading was decided

Old rule (`qa/screen/live.mjs` before this change): blame the pointer blob nearest the
vehicle's *centre*; stand down only when another vehicle's centre was within 3 px of that
distance. But a tip sits ~13 px from its owner (the `tipFor` offset past the capsule edge),
while pile vehicles sit 8–20 px apart. A neighbour heading at this vehicle therefore puts
its tip *on this centre* — nearer the centre than this vehicle's own tip — and a merged
blob's centroid can sit degrees off every bearing it covers.

Probes (real feed, 390x844 Chromium, drawn tip features + pointer-pass blobs per view)
found, in every flagged case, the vehicle's own tip ink at its expected place — centre plus
bearing times the pointer offset (the formula reproduces isolated tips to ~3 px):

- Dark Live z14, vehicle 9302 (bearing 289°): the blamed blob (4.4 px SE of centre) is
  vehicle 9356's tip (9356 is 17 px away, bearing 318°; its expected tip lands within
  1.5 px of that blob). 9302's own tip is inside a merged blob (1,529 px, box
  128.7–144.4 × 364.3–385.6) that also covers three other expected tips.
- Dark Go z12.5, vehicles 9348/6233 (both bearing 316°): each reads the other's tip,
  which lands on its centre, while its own tip sits separate and exactly on bearing
  (9–10 px out, angle 316–317°). Vehicle 6044 (56°) likewise: nearest blob 0.3 px from
  its centre, own tip at 13.6 px on 55°.
- Dark Live z10, vehicle `…101E_34` (276°): three trains within 5–11 px; its expected tip
  place lies inside an 846 px merged blob whose centroid reads 39° off bearing.
- Light Live z12 flags are the same shape (own tip on bearing is the second-nearest blob).

Crops read for this section: `crop-_before-union-dark-live-14.png` (capsules stacked at
Union Station, tips at their edges) and `crop-_before-union-P-dark-live-14.png` (the
pointer pass alone: two clusters of overlapping triangles — the merged tips pixels
cannot attribute). Full before/after riders: `before-`/`after-dark-live-12-rider.png`,
`before-dark-live-12-P.png`, `after-light-go-14-rider.png` — all read at 390x844; the
drawing is unchanged, only the detector's reading of it.

## The detector fix (`qa/screen/live.mjs`, `judgeLive`)

Attribution is now by *expected tip place* (centre + bearing × pointer offset, with the
layer zoom ramps mirrored from `live.js`, as the alert cap already was):

1. A blob within 8 px of a vehicle's expected place, nearer that place than any other
   expected place by >3 px, is its tip: drawn right.
2. Ink whose box covers the expected place is a merged/shared tip: pixels cannot
   attribute it, so the vehicle stands down (no finding).
3. Otherwise only a blob *owned by nobody* (near no expected place) within 30 px of the
   centre can condemn a heading, under the old rival-centre guard. A flipped tip on an
   empty expected place is still caught; a complete absence of pointer ink still flags.

The legacy-bearing plant now judges planted pointer ink against the *clean* drawn
reference (the page's own next-stop headings), like the vehicle plants already did.
Judging it against the planted bearings excused the plant by construction on the real
feed (no `nextOf` ground truth there) — its earlier "caught" there was misattribution
coincidence. On the recorded feed `nextOf` gives the same judgement independently.

Unit tests (`test/screen-live.test.mjs`, 22/22; the three new ones fail on the old rule):
neighbour tip on a centre with own tip on bearing is clean; a merged blob covering the
expected place stands down; a flipped tip beside a neighbour tip on the centre still
flags (on the flipped blob, not the neighbour's).

## Runs (real feed, 390x844 Chromium dpr 3, ports 8790/8791)

Before the fix, the 14-view subset (Network z10; Live z10/12/14; Go z12.5/14/15.5;
light+dark) raised 22 `live-heading-off` and nothing else (Live dark 2/6/1, light 0/6/2;
Go dark 4/1/1, light 4/2/3).

After the fix, the full 18-view set (Network z10/12/14, Live z10/12/14, Go z12.5/14/15.5,
light+dark, downtown) raises **0 findings in every view**.

Planted faults, detector judging planted ink against the clean reference — all caught,
light and dark, on both feeds: `vehicle-moved` (29.8–29.9 px after, 0.1–0.3 px before),
`vehicle-missing`, `alert-moved`, and `legacy-bearing` (real feed: 4 findings light,
6 dark, e.g. pointer at 359° vs clean bearing 102°, diff 103°; recorded feed: the #524
vehicle at 359° vs next stop 221°, diff 138°). `plant-legacy-bearing-P-dark.png` is the
planted pointer pass from the real-feed dark run. One transient `live-dominates` reading
appeared in a single plants-run clean view (dark z14) and did not recur in the smoke run
or the plants rerun; it is unrelated to heading attribution (that code is untouched).

Checks: `test/screen-live.test.mjs` 22/22. `npm run check:recall`: nothing worse than
`baseline.json`. Full `npm test`: 1811 tests, 1805 pass, 3 fail (the known front-page
sketch test and pmtiles-pack/pmtiles-warm on this worktree's missing
`public/vendor/pmtiles.mjs`; neither touches this change), 3 skipped.

Full run captures stay in `qa/.scratch/screen/live-591{final,c-real-plants,c-recorded-plants}`
(ignored by git); the pictures above are the ones read for this section.
