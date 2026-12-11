# Train-icon options (#385) — design review notes

Captures: `qa/fade-review/capture.mjs --captures-only`, WebKit iPhone viewport
390x844, REAL recorded positions (`VehiclePosition-2026-10-13T1650-MDT.pb`:
583 rows, 580 drawn). Views: `fivepoints:12:dark`, `union:14:light`,
`union:10:dark` × treatments `none,ringfade,capsule,invert,halo,trail,
capsuleinvert` = 21 PNGs, all inspected individually and again in the
`compare-*.png` / `crop-*.png` sheets.

Rendered live marks (script `manifest.json`, same in every treatment unless
noted): union-14-light 44; union-10-dark 389 (none) / 391 (others);
fivepoints-12-dark 158 (none, ringfade) / 159 (others). No shot had a count
of 0; no shot failed in the final run; nothing was skipped.

## Capture caveat (read first)

The first capture attempt failed on the first shot
(`no live features rendered for union z14 light`). Diagnosis with a probe
page: the live relay was delivering a snapshot (264 vehicles), and every
capture attempt injected the recording and *then* called
`window.__rtdSetTreatment(...)`, whose `install()` → `refresh()` → redraw of
the relay's latest vehicles wiped the injected recording (probe: injected
sentinel 1 feature → 264 after the treatment call; sentinel survived when
re-injected without a treatment call). I stopped only my own live-relay
server (site server stayed up), re-probed (sentinel now survives the
treatment call), and re-ran the full capture successfully. Consequence: every
shot shows the page's "Live positions aren't loading right now." banner under
the Live button — that is an artefact of stopping the relay for the capture,
not part of any treatment. Positions in frame are the recorded snapshot in
all 21 shots.

All non-`none` treatments also fade the static route badges to 0.3 opacity
by design (`public/js/live-badges.js`). Where notes below say a badge
"disappears", that fade is intended; covering of *station/place names* is
called out separately.

Trains actually in each recorded frame (from the recording itself):
union-14-light — E and C at the same spot at Union Station, G and A just
south-east on their tracks; fivepoints-12-dark — B, G, A on the north/west
edges and C+E+A+G converging at the bottom-left (Union Station) corner; there
is **no N train in the fivepoints frame** — the pink "N" disc on the purple
line in the `none` shot (top of the view, and again mid-left) is a static
badge, which is why it fades to a faint blob in every treatment. Several
vehicles in the feed have bearing 0 (e.g. the union-14 A and G trains), so
their marks point north by default in every treatment; direction read from
those pins means "bearing as recorded", not true heading. Two trains sit at
(essentially) the same point at Union Station in two views (C+E), so their
marks overlap each other in **every** treatment including `none`.

## Per-option notes

Questions per option, against the `none` ("Today") shot of the same view:
(1) hides a station/place name `none` shows? (2) tell train from route badge?
(3) letter readable? (4) direction visible?

### none — Today (baseline)

- Small teardrop/dot pins in line colour with the route letter. At
  union-14-light the Union Station badge row (A B G N C) and the "Union
  Station" heading are fully legible; the E, G and A trains are small pins on
  the tracks below/right. At union-10-dark the train dots look much like the
  static discs (train = on the line, badge = beside the name) — the confusion
  this issue is about. Direction: a small tip exists on the dot/pin but is
  easy to miss at z10; z14 pins show it better.

### B: ring + fade badges (`ringfade`)

- (1) Hides names: at union-14-light the enlarged E train pin (on top of the
  C train at the same point) covers the static **E badge** and the final "n"
  of "Union Statio[n]" — the heading is otherwise clear. At union-10-dark the
  pin cluster at Union Station sits over the "U" of "Union Station" (it does
  too in `none`, where the cluster is smaller); no other station name
  (Westminster, Pecos Jct, Lamar, Perry, Alameda, Eastlake/124th, Thornton
  Crossroads, Littleton/Mineral…) is covered. At fivepoints-12-dark no station
  name is covered: "38th / Blake", "40th / Colorado", "48th Ave / Brighton"
  and "Auraria West Campus" stay clear in all treatments; the A pin sits
  *above* the "38th / Blake" text. The static badge row at Union Station
  (union-14) is faded to pale discs by design — that is the treatment's
  intent, but it is a real legibility loss against `none`.
- (2) Train vs badge: clearly better than `none`. The thick contrasting ring
  plus teardrop tip separates live pins from the (now faded) static discs;
  in fivepoints the ringed B/G/A pins stand out from the dark map.
- (3) Letter: readable in all three views (light letter on line colour;
  dark letter on yellow/cyan at z14/z10). Overlapping C+E at Union Station:
  only the top pin's letter reads — true in `none` too.
- (4) Direction: tip visible and correctly rotated where bearing is recorded
  (e.g. G/A pins at union-10 pointing along their lines; at union-14 G and A
  point up, consistent with bearing 0/one-way track). Where bearing is 0 the
  tip points north regardless — indistinguishable from any other treatment.

### D: capsule (`capsule`)

- (1) Hides names: same footprint problem as B at union-14 (E capsule covers
  the E badge and "n" of "Union Station"). At union-10-dark the capsules in
  the Union cluster cover the "U" and overlap each other more than B's pins
  (E/W/G/A stack into one clump — several letters partly covered). No
  fivepoints station name covered; the bottom-left E/A/G capsules overlap
  each other, squeezing the G letter, but "38" labels and "Auraria West
  Campus" stay readable.
- (2) Train vs badge: the most badge-unlike shape of the set — a vehicle body
  with a white outline, impossible to mistake for a static disc, even where
  badges have faded.
- (3) Letter: upright (text does not rotate with the capsule) and readable on
  the coloured fill in all views. In the union-10 cluster, overlap — not the
  capsule itself — hides parts of some letters.
- (4) Direction: capsule nose points along the bearing (horizontal on the
  east–west lines at z10, diagonal on the N/B lines); clearest "vehicle
  heading" read of the set where bearing ≠ 0. At union-14 the G/A capsules
  are vertical (bearing 0).

### E: inverted pin (`invert`)

- (1) Hides names: same union-14 E-pin coverage as B (E badge + "n"), badges
  faded as in B. No other station name covered in any view. At union-10 the
  white pins over the Union cluster cover the "U" as in B/D.
- (2) Train vs badge: white/ground-filled pin with a thick line-colour edge
  stands apart from the faded coloured badges on both light and dark maps.
  On dark maps the many plain-white bus dots are the nearest lookalike, but
  train pins are larger and carry a coloured edge + letter.
- (3) Letter: line-coloured letter on the light fill — readable everywhere;
  the yellow G on white is the lowest-contrast case and still legible at 3x.
- (4) Direction: teardrop tip as in B, visible; same bearing-0 caveat.

### F: halo (`halo`)

- (1) Hides names: same coverage as B (union-14 E pin + badges; union-10 "U").
  The halo itself is a soft wash that extends past the pin, so where pins
  cluster (union-10 Union Station, fivepoints bottom-left) neighbouring
  labels get a coloured haze over them rather than being blocked outright.
  No station name becomes unreadable from the halo alone in these frames.
- (2) Train vs badge: pins keep their shape and gain a line-colour glow;
  distinct from faded badges, less crisply than B's hard ring on the light
  map (halo is faint on the pale union-14 background) and stronger on dark.
- (3) Letter: readable in all views (same pin/letter as baseline).
- (4) Direction: tip still visible, but the halo softens it most at z10 in
  the Union cluster; weakest direction read of the pin-based options there.

### G: trail (`trail`)

- (1) Hides names: same as B. Trail dots are small and sit on the line behind
  the pin; they do not cover names in these frames.
- (2) Train vs badge: as B (ringed pin), plus a dotted trail. In the union-10
  crop the trail dots behind G (west line), B (vertical) and A pins are
  visible at 3x; at 1x they are subtle and can be mistaken for the white bus
  dots that cover the dark map.
- (3) Letter: readable as in B.
- (4) Direction: potentially the richest read (tip + trail behind), and the
  trail confirms heading where the tip is small — e.g. union-14 A pin has
  cyan dots trailing below it (bearing 0, moving "north" per feed). At
  z10 the trail is the first thing lost at small sizes.

### H: inverted capsule (`capsuleinvert`)

- (1) Hides names: same capsule footprint as D (union-14 E capsule covers E
  badge + "n"; union-10 cluster covers "U" and overlaps itself; fivepoints
  bottom-left overlap squeezes G between E and A). No fivepoints station
  name covered.
- (2) Train vs badge: light-filled capsule with line-colour edge — as
  badge-unlike as D, and on dark maps the pale body pops more than D's
  coloured fill.
- (3) Letter: line-coloured letter on pale fill, upright, readable; yellow G
  on white is again the lowest-contrast letter (legible at 3x, weakest at 1x
  in the union-10 crop).
- (4) Direction: nose as in D — clear where bearing is recorded, vertical at
  union-14 for the bearing-0 G/A trains.

## Cross-cutting observations

- Badge fade (all treatments except `none`) trades static-badge legibility
  for train prominence: at union-14-light the Union Station A B G N C row
  goes from crisp to pale ghosts. That is the design of B/D/E/F/G/H, but it
  is visible in every treatment column of `compare-union-14-light.png`.
- No treatment hides a *station name* that `none` shows outside the Union
  Station cluster itself, where pins already sat on the name in `none` and
  every treatment's larger marks cover more of "Union Station" (union-14:
  last letter; union-10: first letter). Five Points names
  (38th / Blake, 40th / Colorado, 48th Ave / Brighton Blvd) survive all
  treatments.
- Overlapping trains are the main letter-legibility failure in *all*
  options, including `none`: C+E at the same Union Station point
  (union-14, fivepoints) and the multi-train Union convergence (union-10).
  Capsules (D/H) overlap most in the union-10 cluster; pin options (B/E/F/G)
  keep more individual letters readable there.
- Direction is visible in every treatment via the tip/nose where the feed
  reports a bearing; for bearing-0 vehicles every option points north, so
  no option can show true heading for those from these frames.
- Files: 21 captures `<place>-<zoom>-<theme>-<treatment>.png`;
  `compare-<view>.png` (7 labelled columns: Today, B, D, E, F, G, H);
  `crop-<view>.png` (same columns, 3x crop of the densest cluster:
  union-14 box (55,255)-(300,485), union-10 box (40,300)-(300,520),
  fivepoints box (0,360)-(210,680), each cell upscaled 3x with Lanczos);
  `manifest.json` from the capture script (rendered counts above).
