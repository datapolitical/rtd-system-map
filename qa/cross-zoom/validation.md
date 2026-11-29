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
