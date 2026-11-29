# Cross-zoom validation — 2026-11-28

Issue #310; draft PR #311. No drawing fixes in this checkpoint.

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

## Mac browser checks still required

- Actual label placement, visibility and ownership in both themes and selected states.
- Appearance and legibility after any drawing changes, including neighboring routes.
- Selection, zoom-boundary handoffs and flashes during motion.
- Loading pictures, icons and sharing image after rebuilding on a browser-capable machine.

No browser, development server or deployment was used for this checkpoint.
