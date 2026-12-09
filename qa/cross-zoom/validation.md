# Cross-zoom validation — 2026-11-28

Issue #310; draft PR #311. The initial detector checkpoint is recorded below;
the first drawing-fix batch follows it.

The original eight-drawing capture has drawing fingerprint
`8ce85ebcccd8821d86add424df8e7fd1caaf21c6973c10b7ef84cb3aebfd3308`,
combined input fingerprint
`37d230c1567c9f5af1c665165879ba85991530403a60a4ea946423d09f06d78c`,
and GTFS SHA-256
`a80cf0a40b2d282811d7ce9417395a01bdebc052e03791bf5058541f5acb2867`.
All captured input hashes were checked. The archived drawing-code fingerprint
is retained as provenance; the source checkout for that historical fingerprint
has not been recovered. The observations used for confirmation were therefore
independently remeasured against the hashed drawings and matching GTFS.

## Grouping and validation

72,026 raw candidates become 13,566 spatial groups, retaining 58,460 repeated
occurrences as references rather than counting them as separate findings.
6,141 observations were independently remeasured before confirming 4,430 groups.

| Classification | Groups | Meaning |
|---|---:|---|
| Corroborated geometry | 4,430 | A built end mark contradicts complete GTFS trip endpoints, or a selected-route interval contradicts both sources with closer/GTFS agreement at its representative point |
| Browser required | 42 | Unsupported eligible label geometry; actual label visibility and association remain unmeasured |
| Topology evidence required | 1,750 | Archived graph discrepancy; graph distances alone do not establish a branch, loop or connection contradiction |
| Source disagreement | 6,133 | The selected drawing, closer drawing and service evidence do not provide corroboration for assigning fault |
| Metadata only | 1,211 | Ordinary stroke memberships do not by themselves establish a displayed route claim |
| Missing evidence | 0 | No additional groups in this category for this captured report |

A group with several classifications is ranked by its best-supported occurrence;
its other classifications and every source/zoom/index reference remain in the
report. Confirmed scope does not extend to every occurrence in that group.
Impact is the maximum measured span or source distance, never a sum of overlapping
intervals. Grouping joins touching paths of the same route/claim within the
smaller of their truth tolerances and 20 ground metres. This grouping cap changes
no detection threshold and cannot delete raw evidence.

## First corroborated groups in review order

| Route | Nearby stop (reference only) | Claim | Largest span/distance, metres |
|---|---|---|---:|
| AB | US 36 & Flatiron Station Gate C | terminal | 11161 |
| 38 | Park Ave W & Delgany St | terminal | 8872 |
| 23 | W 14th Ave & Newland St | corridor | 7681 |
| 44 | W 38th Ave & Pierce St | corridor | 7591 |
| 120L | Sable Blvd & 120th Ave | terminal | 7524 |
| 145X | Sable Blvd & 120th Ave | terminal | 7524 |
| GS | Jackson St & 24th St | terminal | 7481 |
| 72 | Westminster Station Gate B | terminal | 7199 |
| EV | Sheridan Blvd & W 8th Ave | corridor | 7152 |
| CV | Sheridan Blvd & W 8th Ave | corridor | 7092 |
| 116X | Sheridan Blvd & W 8th Ave | corridor | 7033 |
| 83 | S Quebec St & Arkansas Ave | terminal | 6192 |

## Detector controls and limits

All seven verified issue examples now have frozen data-only controls. These
include the original three screenshot-area finds; no phone images are included.
The selected-route controls for 23, 80 and 206 retain the captured overlay,
closer overlay, matching-feed segments, anchors and input hashes. The detector
contains no network-specific route, street or coordinate rules.

Junction calibration splits at existing vertices on segments, including a
route ending on a through-line. Bare geometric crossings do not establish
junctions or transfers. Graph degree/cycle changes alone are insufficient:
branch arms and loop perimeters must have geometric discrepancies. All archived
topology candidates still require the calibrated scan or further service evidence;
they are not included in the corroborated count above.

Labels check each eligible portion against the coarse route, next drawing and
GTFS, including a label following a wrongly drawn coarse route. Placement and
visibility are explicitly unverified. An unsupported eligible portion is a
browser review target, not proof that the reader saw that label.

`node test/cross-zoom-geometry.test.mjs` passes 20 controls.
`npm run check:recall` passes unchanged: historical Classic default known
case/build pairs 18/34 and planted faults 29/53; targeted planted faults 36/53.
The recall baseline is unchanged. Historical recall does not establish current
map acceptance.

Reproduce a captured report's grouped validation with:

```sh
node qa/cross-zoom/findings.mjs <raw-report.json> <captured-data-dir> <matching-gtfs.zip> > <findings.json>
```

The command verifies every recorded input hash and the feed hash, remeasures
all proposed confirmations, and fails on a distance or source-membership mismatch.
Fresh `check:cross-zoom` runs include a `summary` with the same grouping, ranking
and evidence classifications beside their raw `pairs`.

## First drawing batch: selected-route source envelope

The build checks each selected route's generalized path against its own RTD
source guide at every drawing scale. A path outside the one-pixel source
envelope falls back to source paths simplified by at most a quarter pixel.
Route identities and geometry remain data-derived. Ordinary bus strokes and
end marks still require their own corrections.

The baseline was rebuilt with matching source. Every bus, terminal, eligible
label and selected-route feature at all eight drawings matched the independently
calibrated captured inputs. Source route and stop files matched byte for byte.
This proves the baseline's equivalence for these checks without attributing
the historical capture's source-code fingerprint to current source.

Drawing code before: `eced92db4c8d61d827d2f300fa28c06d668c4480d6963a65e6769af415a49f08`.

Drawing code after: `7c8daa93ee8b5f11af7a7b93e4c9a901c6bd0ebdfd20161490048ac73311ab32`.

Complete input fingerprint before: `a913c4c7b81dfe02a53fe73d27c70b9987272eb4c770ec19463cb27ed5dcd398`.

Complete input fingerprint after: `61201744bd47f4445cb4f6efe3be20ba6026ea5e8f7056528e0794c22df11426`.

The opening-only drawing fingerprint excludes the separately loaded selected
route overlays; code and complete input fingerprints distinguish this change.
Both scans use the matching GTFS SHA-256 recorded above.

| Measurement | Calibrated baseline | After source guard |
|---|---:|---:|
| Raw candidates | 71,704 | 39,070 |
| Spatial groups | 13,607 | 12,899 |
| Repeated occurrences | 58,097 | 26,171 |
| Corroborated geometry groups | 4,430 | 108 |
| Browser-dependent labels | 161 | 161 |
| Topology/service evidence required | 1,672 | 1,616 |
| Source disagreements | 6,133 | 0 |
| Missing evidence | 0 | 0 |
| Metadata-only groups | 1,211 | 11,014 |

Groups use their best-supported occurrence. These are not interchangeable
fault counts: ordinary-stroke memberships remain metadata when a selected
occurrence no longer supplies a visible route contradiction. The count
reduction does not establish that the ordinary strokes are correct.
The full after-scan has zero selected-route corridor candidates on all seven
zoom pairs at the unchanged two-pixel detector tolerance. All 108 remaining
corroborated groups are terminal claims.

| Verified example | Before scoped contradictions | After | Result |
|---|---:|---:|---|
| 73, 83: South Quebec Street near Leetsdale Drive | 4 | 4 | Still requires correction |
| 11: South Monaco Parkway at Leetsdale Drive | 6 | 6 | Still requires correction |
| 135: South Chambers Road at Quincy Avenue | 4 | 4 | Still requires correction |
| 483: South Chambers Road near Pheasant Run | 4 | 4 | Still requires correction |
| 23: W 14th Ave & Newland St | 1 | 0 | Geometry clean on every pair |
| 80: Washington St & 78th Pl | 1 | 0 | Geometry clean on every pair |
| 206: Baseline Rd & Meadowbrook Dr | 1 | 0 | Geometry clean on every pair |

Each fixed anchor has zero contradictions on every pair: 8.75→10, 10→11,
11→12, 12→13, 13→14, 14→15 and 15→16. This verifies geometry near the
recovered anchors; visibility and visual acceptance remain unmeasured.
The four remaining verified examples total 18 scoped contradictions.

The rule changes all 108 selected-route geometries on each of the eight
drawings. All 108 identities remain present at every scale; none was lost.
Appearance and legibility of this wider change still require Mac review.

Validation completed:

- 24 cross-zoom tests pass, including all seven frozen examples and build
  regressions for the three selected-route cases at every coarser scale.
- The three new build regressions fail with the guard removed and pass with
  it restored. Frozen bad fixtures remain detectable.
- 98 sheet, four route-composition and two repository privacy tests pass.
- Historical `check:recall` passes unchanged: 18/34 known case/build pairs,
  29/53 default plants, 36/53 targeted plants. Baseline unchanged.
- `npm run sheets` rebuilt all eight drawings; `node scripts/tiles.mjs` cut
  7,427 sheet tiles and unpacked 7,733 ground tiles.
- The full fingerprint-checked `check:cross-zoom` scan completed, and source,
  built-data and report code fingerprints match.
- Independent remeasurement of 161 proposed confirmation observations passed
  against the after-report's hashed inputs and matching GTFS archive.

The publish check fails because `public/data/programs.json` was recorded from
another drawing or MapLibre. Regenerate its browser-produced warm data on
the Mac and rerun that check. No browser, server or deployment was used here.
No visual acceptance is claimed.

## Mac browser checks still required

- Actual label placement, visibility and ownership in both themes and selected
  states (161 grouped eligible-label concerns remain).
- Appearance and legibility of all changed selected paths on every drawing,
  including neighboring routes and the three repaired locations.
- Selection, zoom-boundary handoffs and flashes during motion.
- Regenerate browser-produced `programs.json`, loading pictures, icons and
  sharing image as required by the build, then rerun the publish check.
  This is not deployment approval.

## Quebec/Leetsdale terminal correction

The false 73/83 ring is on RTD stop 19500, S Quebec Street at Arkansas
Avenue. `termini` had treated a nearby stop served by the route as evidence
that the route ended there. The matching feed has 275 route 73 trips, 59
83D trips and 229 83L trips, all with resolved first and last stops. Including
short turns, the closest 73 endpoint is stop 16178, approximately 650 m from
the ring; the closest 83D/83L endpoint is Nine Mile, approximately 6,192 m
away. The feed SHA-256 is the one recorded above.

The build now records every scheduled trip's first and last stop, grouped by
map route. If a route's trip endpoints are incomplete, no endpoint evidence is
recorded for it. A ring retains a route when an endpoint is within eight pixels
or 570 ground metres, whichever is greater; 570 m is the existing 320 m stop
reach plus the 250 m permitted simplification of a terminal loop. Missing or
invalid evidence leaves the mark unchanged. Filtering happens only when the
end marks are emitted; it does not move or remove streets. This conservative
allowance is wider than the detector's eight-pixel candidate tolerance at some
zooms, so other terminal candidates can remain.

The matched-source eight-drawing rebuild and targeted seven-pair scan found:

| Verified case | Before | After |
|---|---:|---:|
| 73/83 Quebec terminal | 4 | 0 |
| 483 Chambers corridor | 4 | 4 |
| 11 Monaco corridor | 6 | 6 |
| 135 Chambers/Quincy corridor | 4 | 4 |
| Selected 23, 80, 206 | 0 | 0 |

The three fixed selected-route controls and the Quebec terminal each have zero
scoped contradictions on all seven pairs. All non-terminal features are
identical to the preserved calibrated baseline on all eight drawings; each
selected-route file matches the prior PR build's recorded SHA-256. The
lettering plan is byte-identical as well. An independent check against all
GTFS trip endpoints preserved 206 route-end claims within the conservative
allowance and removed 86 claims outside it (counts are per drawing, not unique
places). The pointwise coverage check found zero newly missing source samples
at every zoom, including route 76. This does not establish visual acceptance
or resolve the other terminal candidates.

The rebuild reused the archived source snapshot and added endpoint metadata
from the matching feed; it was not a fresh `build:data` run, and its data-code
fingerprint is consequently old. During the long drawing run, the endpoint
extractor and drawing guard were tightened to treat malformed input as unknown.
Re-extraction using the final code produced identical endpoint metadata, and
all 108 routes' endpoint arrays pass the final guard, so those defensive changes
cannot alter this snapshot's drawings. The sheet-code fingerprint and all scan
input hashes were checked. A fresh data build is required before publishing.
The endpoint metadata adds about 3.3 KB gzip to this snapshot's `meta.json`.

The frozen Quebec regression exercises the actual drawing path, keeps the
street, preserves a real short turn on every zoom, and preserves unknown or
incomplete evidence. Three controls fail when the guard is removed. A separate
trace showed `unslivered` adding 11 to 83/65 and 135 to 153/139 near the two
remaining corridor anchors. No folding or membership trial is included in this
fix. Browser appearance, labels, motion and image/program regeneration remain
for the Mac, as specified in issue #310.

The complete fingerprint-checked scan reported 38,984 raw candidates, 12,848
spatial groups and 57 corroborated geometry groups, down from 39,070, 12,899
and 108 after the first batch. Independent `findings.mjs` remeasurement against
the hashed inputs and matching GTFS archive passed for the remaining groups.
The scan still has 161 browser-dependent label groups, 1,616 requiring
topology/service evidence and 11,014 metadata-only groups; those categories
are not confirmed fault counts. The rebuilt drawing fingerprint is
`42b6b0dd07d34e82bd32fdaea3b944cfcf3a1c2243604a931c270849c9c35a88`,
the drawing-code fingerprint is
`242254ec331b751febec9dc2662d9faf257440d1649d07cef8b9d65e384be5af`,
and the complete scan-input fingerprint is
`86b2aea71edc3a64382e1841b00ccfc97c63e7a9f5a58960552974a30bc6c65b`.

## Route 11 junction at Monaco/Leetsdale: zoom-10 increment

A fresh RTD source build at PR head `41dadd1` produced all eight drawings using
the matching GTFS archive above. The route and street sources hash to
`b5960013c506ec8c085aec8cb83abfdf3ff4be4eee5ebd16e5b93af975ccfda7` and
`4d992330aea99235143b0f145c3a4f0dfc1f0c7867ef612aa1b7ebd024473f95`.
The updated drawing code was then run against those same fresh inputs for all
eight drawings. Baseline and candidate scan-input fingerprints are
`ba53ae519d60b3a5a87a7b9b92beeb1ce62d9c93d8b220d97c88638b9a5e7765` and
`0a5e19b561a080e60f7cfa00d1f9fbf36e6527b295aff12cb6fe8988fc53f5bc`.
The candidate's drawing-code fingerprint is
`053ec961a238ad23ffccee11cf5d419c0454b96e573b2fb209f447d5708ed489`.

The strip at this junction had a shared connector and separate 83 and 65 legs;
folding the 11 branch added 11 to both legs. A conservative topology and source
guide check retains that branch when both legs leave the guide. It has no
route- or place-specific exception, and missing guidance leaves the existing
strip rule in force. In the zoom-10 drawing, two false shared strokes become
three separate source-aligned strokes. Their GTFS-derived source weights are
83: c15/15 minutes, 65: c30/30 minutes, and 11: c30/30 minutes. The matching
GTFS shape distances at their midpoints are about 70, 1 and 33 projected
metres respectively. The frozen RTD extract checks the false 83 and 65 legs,
the 11 branch and all three weights; the branch assertion fails with the guard
removed. A separate test keeps an ordinary thin strip unchanged with guides.

Across all eight drawings, no sampled source point became newly uncovered;
12 route 11 points were recovered at zoom 10. Every bus-end feature and all
selected-route features are identical as sets. The selected-route file at
zoom 10 changes feature order but not features; other selected files are
byte-identical. Only the zoom-10 ordinary drawing changes: the two bus strokes
become three, and one route 65 label moves from around 39.745 to 39.716 north.
Actual label placement and visibility require the Mac. The four previously
fixed examples remain clean in the seven-pair scan. Route 11's scoped count
falls from 6 to 2: its zoom-10/11 count falls from 2 to 0, while two findings
remain in the zoom-8.75/10 pair. Route 135 remains 4 and route 483 remains 4.
The full candidate scan has 38,977 raw candidates, 12,844 groups and 57
corroborated terminal groups; independent remeasurement checked 75 observations
against hashed inputs and matching GTFS. Other classifications remain separate
from confirmed faults.

The fresh baseline and candidate lettering plans report the same nine
`gave-way` audit records. Eight street-name labels at zoom 15 have recorded
collision reasons at zoom 16; one 116X/CV/EV route list at zoom 13 records a
handover reason but no linked successor at zoom 14. The current page does not
yet render this plan directly. Actual visibility and handoffs require Mac
inspection, including the moved route 65 label.

Focused tests and historical recall pass. After refreshing this session's
ignored generated data and regenerating its loading sketch, the full host suite
passes 774/774. Local tile generation passes. The publish check still requires
Mac regeneration of browser-produced `programs.json` and the page's opening
view, followed by a fresh check. No browser, server, merge or deployment was
used on mini.

## Route 135 at Chambers/Quincy: zoom-10 increment

The next source-guided guard retains a branch when its two alternative streets
are each longer than the slim-strip width, only one end shares onward service
with an alternative, and both alternatives leave the branch's own guide by
more than 2.5 pixels. It judges whole sides, not the number of edges RTD used
to cut them. A frozen RTD extract checks the 135 branch, the separate 153 and
139 legs, their c60/60, c15/15 and c60/60 source weights, and the genuinely
shared 135/139 c30/30 stretch. The control fails when this guard is removed and
still passes when source streets are split into more pieces.

All eight drawings were redrawn from the fresh, matching-feed source described
above and compared with the route 11 increment. No source sample became newly
uncovered; 14 route 135 samples were recovered at zoom 10. Every bus-end
feature and all selected-route features are unchanged as sets; the zoom-10
selected-route file changes order only. Only zoom 10's ordinary drawing
changes: four strokes become six and two labels (153 and 139) move. Source
street frequencies and matching GTFS shapes support the changed route 135,
139 and 153 memberships and weights at their measured midpoints. The existing
thin-strip and route 11 controls pass.

In the seven-pair scan, route 135's zoom-10/11 count falls from 2 to 0. Its
widest/zoom-10 count rises from 2 to 4 because the corrected finer drawing now
exposes more of the still-wrong widest drawing. Thus its total remains 4; this
is a partial correction, not completion of the 135 example. Route 11 remains
2 in the widest pair and 483 remains 4. All four previously fixed anchors stay
clean. The candidate has 38,974 raw candidates, 12,843 groups and 57
corroborated terminal groups; categories are not interchangeable fault
counts. The scan-input fingerprint is
`e703bbcd9df41bc323f6770b244e2ee8f6e8ed0306c2ef4f11654a7ab4864fc6`, and
the drawing-code fingerprint is
`7b2e4ebfb46daed7415841eba4a2cb65d0a4df923038c27394160d06a9801d16`.
Independent GTFS remeasurement passed for the confirmed observations. The
refreshed full host suite passes 777/777; see the PR for CI and recall status.
The moved 153 and 139 labels, as well as appearance and handoffs, require the
Mac visual checks described in #310.

## Route 483 at Chambers/Pheasant Run (2026-12-04)

The widest drawing moved route 483 east along Quincy and down Chambers. It now
forks off where 135 and 139 turn east and runs to its shared 153 stretch, as
its RTD source street does. The rule reads only route memberships and each
route's source guide; the conditions are in DESIGN.md.

All eight drawings were redrawn twice from one saved source snapshot (feed
SHA-256 `a80cf0a40b2d282811d7ce9417395a01bdebc052e03791bf5058541f5acb2867`),
with the previous head (`0ef22c2`) and with this change. This was not a fresh
`build:data` run. The previous-head scan reproduces the scan-input fingerprint
recorded above (`e703bbcd…`). After: scan-input fingerprint
`3f6b14fc6096b87f691c14c79d1efdb73f5df96d8604c60ac0f1592803b0455d`, drawing
code `f11051a77dfc7aec7124ece978ca9a410aa6b2b0bfb2d5a18a77e896415097d7`.

| Scoped contradictions, all seven zoom pairs | Before | After |
|---|---:|---:|
| 483: South Chambers Road near Pheasant Run | 4 | 0 |
| 11: South Monaco Parkway at Leetsdale Drive | 2 | 2 |
| 135: South Chambers Road at Quincy Avenue | 4 | 4 |
| 73/83 Quebec, selected 23, 80 and 206 | 0 | 0 |

- Only the zoom-8.75 drawing changes: six bus strokes become seven. Zooms 10
  to 16 are identical. End marks, labels and selected-route features are
  identical as sets at every zoom.
- Source samples about every 150 m, all bus routes, two-pixel tolerance: none
  became uncovered at any zoom; at zoom 8.75, 72 route 483 and 10 route 153
  samples were recovered.
- Frequency: the new 483 stroke is 60-minute, as its source street. The
  135/139/483 stretch north of the fork changes from class 60 to 30, now
  matching its source street. Other changed strokes keep their class. The
  135/139 stretch on Quincy is still drawn as class 60 where its source street
  says 30; this predates the change.
- Full scan: 38,964 raw candidates (previously 38,974), 12,838 groups (12,843)
  and 57 corroborated terminal groups (57). 75 confirmation observations were
  remeasured against the matching feed.
- `test/route483-strip.test.mjs`: the two branch tests fail on the previous
  head; the coverage test fails without the 0.15-pixel adjustment (route 153
  loses source points at the tolerance edge). `check:recall` passes with
  nothing worse than the baseline. The local full run passes 779/781; the two
  failures (loading sketch, stop frame) also occur on the previous head with
  the same stale local generated data.
- A plain line plot of the stretch, before and after, shows no new gap, jog,
  hook or braid. It is not a browser rendering.

Unverified, needs a Mac: the zoom-8.75 appearance of the new 483 fork and the
adjusted 153 line in both themes and with 483, 153, 135 and 139 selected,
label visibility there, and the handoff from zoom 8.75 to 10.

## Widest drawing: route 135 fixed, route 11 held back (2026-12-04)

The widest drawing (zoom 8.75) sent route 135 up Chambers with 153 and west
along Quincy. Its junction there is a triangle with legs of about 4 and 5
pixels, too short for the zoom-10 guard, and a wider four-sided strip around it
would take the branch again, so the kept branch is now held against later
strips. The conditions are in DESIGN.md; they read route memberships and each
route's source guide.

All eight drawings were redrawn from the same saved source snapshot as the
route 483 entry (feed SHA-256
`a80cf0a40b2d282811d7ce9417395a01bdebc052e03791bf5058541f5acb2867`) and
compared with its drawings. This was not a fresh `build:data` run. Scan-input
fingerprint `852fdae809a7ed9aea1dfa0bfd676531a008db05cd8fecef48c84f92709187d0`,
drawing code
`5e604004efbfeb23eb1ad628d854e45cd7153e1da2348f73fa5f234e0d675a31`.

| Scoped contradictions, all seven zoom pairs | Before | After |
|---|---:|---:|
| 135: South Chambers Road at Quincy Avenue | 4 | 0 |
| 11: South Monaco Parkway at Leetsdale Drive | 2 | 2 |
| 483, 73/83 Quebec, selected 23, 80 and 206 | 0 | 0 |

- Only the zoom-8.75 ordinary drawing changes: four bus strokes become five
  and one bus label moves. All selected-route files, every non-bus mark apart
  from that label, and zooms 10 to 16 are identical.
- Source samples about every 150 m, all bus routes, two-pixel tolerance: none
  became uncovered at any zoom; at zoom 8.75, 11 route 135 samples and one
  route 139 sample were recovered. No route gains a break at zoom 8.75.
- Frequency: the new 135 branch is class 60 and the Chambers stroke is now 153
  alone at class 15, as their source streets. The shared 135/139 stretch on
  Quincy changes from class 60 to 30, matching its source (the earlier note
  above); the 139 stretch east of the fork stays class 60.
- Full scan: 38,960 raw candidates (previously 38,964), 12,837 groups (12,838),
  57 confirmed terminal groups (57). The separate GTFS remeasurement of the
  confirmed observations was not rerun.
- `test/chambers-widest-strip.test.mjs`: both branch tests fail on the previous
  head. `check:recall` passes with nothing worse than the baseline. The local
  full run passes 782/784; the two failures (loading sketch, stop frame) also
  occur on the previous head with the same local generated data.
- On current data the earlier route 483 chain-of-streets guard no longer
  matches at zoom 8.75, because the held 135 branch leaves 483's side alone.
  483 stays clean. Its frozen test still passes; whether to remove that guard
  is left for a follow-up.
- A plain line plot of the junction, before and after, shows no new gap, jog,
  hook or braid. It is not a browser rendering.

Route 11 at Monaco/Leetsdale is the same kind of triangle, but neither end
shares onward service and its legs are just over the slim width. Allowing both
(at most one shared end; legs up to slim + 1 pixels) takes 11 from 2 to 0, puts
route 65 back on Monaco as one connected line (67 samples recovered, plus 10 on
route 11, 8 on 10 and 2 on 6), and moves four samples just past two pixels:
route 10 at 39.73290,-104.90643 (1.954 to 2.160 px), 3 and 3L at
39.71120,-104.91937 (1.997 to 2.000) and PD at 39.67005,-104.92722 (1.995 to
2.036). The route 10 sample was within tolerance only of a drawn route 10
stretch on Quebec, beside a Quebec–Monaco link that is missing both before and
after. Because no source coverage may be lost, this is not applied.

Unverified, needs a Mac: the zoom-8.75 appearance of the 135 fork and the
slightly reshaped 139 line east of it, in both themes and with 135, 139, 153
and 483 selected; the moved bus label; and the handoff from zoom 8.75 to 10.

## Widest drawing: route 11 fixed, coverage exception accepted (2026-12-04)

Chris looked at real-map before/after screenshots of Monaco/Leetsdale at zoom
8.75 (light theme, rendered on mini from the snapshot below) and accepted the
fix held back above. The short-leg junction rule now also applies where
neither end shares onward service and a leg is up to one pixel over the slim
width (DESIGN.md).

All eight drawings were redrawn from the same saved source snapshot as the
two entries above (feed SHA-256
`a80cf0a40b2d282811d7ce9417395a01bdebc052e03791bf5058541f5acb2867`) and
compared with the `0ad7d28` drawings. This was not a fresh `build:data` run.
Scan-input fingerprint
`de86339c6167e251ae32463039cb5f6982bdeb910b31c7250a771efcf9849bd5`, drawing
code `c48cfdb22e0266b18b7f860efc22d12567fb2bbff9f401818f464bee1287480d`.

| Scoped contradictions, all seven zoom pairs | Before | After |
|---|---:|---:|
| 11: South Monaco Parkway at Leetsdale Drive | 2 | 0 |
| 135, 483, 73/83 Quebec, selected 23, 80 and 206 | 0 | 0 |

- Zoom 8.75: 28 bus strokes and 2 route-list stacks are replaced by 32
  strokes, 3 stacks and 3 bus labels. Route 11 runs along Mississippi; route 65 is one
  connected line on Monaco.
- Zoom 10: the same rule now also keeps two other source-backed branches.
  Route 83 near 39.672, -104.866 gets its own
  diagonal, off the 105 and 21 legs (class 30, its own frequency); route FF
  near 39.800, -104.931 gets its own short piece, off the 48 and 49 legs. Six
  bus labels move with them. Zooms 11 to 16 and all selected-route files are
  identical (zoom 8.75 selected file differs in order only).
- Source samples about every 150 m, all bus routes, two-pixel tolerance:
  zoom 8.75 recovers 87 (65: 67, 11: 10, 10: 8, 6: 2) and moves four past the
  tolerance, the accepted exception: route 10 at 39.73290,-104.90643
  (1.954 to 2.160 px), 3 and 3L at 39.71120,-104.91937 (1.997 to 2.000), PD
  at 39.67005,-104.92722 (1.995 to 2.036). Zoom 10 recovers 2 route 83
  samples and loses none. No other zoom changes.
- Full scan: 38,932 raw candidates (previously 38,960), 12,824 groups
  (12,837), 57 confirmed terminal groups (57).
- `test/route11-monaco-strip.test.mjs` on a frozen extract
  (`test/fixtures/route11-monaco.json`): the branch tests fail on `0ad7d28`
  and pass now; the exception test holds moved samples to at most 2.2 px and
  two per route. With route 11's source streets cut in two, 11 still keeps
  its branch, but 65 then takes Quebec for a short stretch instead of Monaco:
  65's place there depends on how RTD cuts the streets, so that control
  checks route 11 only.
- `npm test` 785/787; the two failures (loading sketch, stop frame) are the
  same stale-local-data failures as on the previous head. `check:recall`:
  nothing worse than baseline.

Unverified, needs a Mac or later browser check: the zoom-10 appearance of the
moved 83 and FF pieces and their six labels, both themes; dark theme at
Monaco/Leetsdale; handoff from zoom 8.75 to 10 there.

## Fresh data rescan and the Quebec ring (2026-12-04, mini)

A data build without the browser steps (`vendor`, `build-data`, `tiles`) at
`51e4e08`, GTFS `Sep26-37419-23-24-20261203-104401` (SHA-256
`bad63717cd9343504e464b37ba032302a4dc7f8c06244941686a1441f98b65d1`), then the
full seven-pair scan (input fingerprint
`ab274d1051e8bfb96b37b002c95815d3fb1937bc3eea071b0f0f1d09f76f5c2e`, drawing
code `c48cfdb22e0266b18b7f860efc22d12567fb2bbff9f401818f464bee1287480d`):

- All seven known places (73/83 Quebec, 11, 135, 483, selected 23, 80 and 206)
  have 0 scoped contradictions on all seven zoom pairs.
- 38,927 raw candidates, 12,824 groups, 57 confirmed terminal groups.

The Mac captures in `mac-checks/pr311/` show a hollow ring at about 39.692,
-104.903 at zoom 10 and 11.5. It is not a route 73 terminal: the feed's 550
route 73 trips start or end only at Belleview Station, Central Park Station,
Quebec & Leetsdale (2 trips end there) and Quebec & Alameda (2 start there).
It sits where the old false 73/83 mark was, about 650 m from the nearest of
those. The fresh zoom-10 and zoom-11 drawings have no bus-end mark there, and
no point feature there was found in the tiles; redrawing the same data without
`busTripEnds` puts a "73, 83" mark back at 39.69201, -104.90337. The captures
therefore do not match this build, and the mark's removal is still unseen on
screen.

The opening view committed from the Mac records drawing `2fa6897a…`; the same
step on mini's fresh data gives `69fd0611…` (and `7c3f14ee…` without
`busTripEnds`). The difference is not explained. Whoever deploys must run the
publish check against the data being deployed.
