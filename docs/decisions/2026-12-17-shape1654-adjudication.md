# 2026-12-17: three held fresh shape groups from nightly 1654 adjudicated on live evidence

Groups f0a096915878 (shape-direction, 39.85569,-104.98689, drawing 3.5),
96d2c2de589a (shape-off, 39.76688,-104.85168, drawing 3.5) and
5b45e0c327ba (shape-off, 39.70137,-104.98972, drawing 4) are held fresh
groups from nightly job 1654 (branch `mac/nightly-full-20261216`, run on
c666612d2). The shape kinds have no crop picture ("Picture: none (no
picture for this kind)"), so live evidence was captured at each
worst-place view: mac-job 1684 (command job on GitHub/Linux, base
35004e28d) opened a fresh page per framing at 402x874, asserted the camera
(zoom and centre within tolerance) and that transit features were rendered
(transitFeats 29; 17 in dark and 20 in light; 59 in dark and 61 in light,
all > 0), in dark and light, and saved the six PNGs and `info.json` under
`qa/faults-shape1654-capture/` (script `qa/capture-faults-shape1654.mjs`).
A road-and-guide probe then read the same views against the basemap
streets and RTD's own route lines: mac-job 1690 (command job, base
2d7cfdb15; the first probe, 1686, failed on a script error and was
corrected). Its output is `qa/faults-shape1654-probe/probe.json`; the
script is `qa/probe-shape1654.mjs`. The captures were read, and for every
sample the nearest street and the nearest street to its own RTD guide
were compared.

All three groups are quieted in the findings store on this evidence. No
threshold was loosened and no detector was changed (so no recall run was
needed).

Principle 1 applies to all three: "Nothing a rider acts on is wrong"
(docs/principles.md). Decisions 2026-11-15 ("No route is drawn on a
street it doesn't take") and 2026-12-06 ("Bus strokes are not moved off a
route's own RTD guide") are quoted in each finding. In each live view the
drawn line follows a street, and the street under it is the same street as
at its own RTD guide, so both decisions are satisfied and no rider-facing
fact is wrong. What fires them is the gap between the drawn line and the
RTD guide's geometry: the guide is offset or simplified at the sampled
point, or the nearest candidate there is a cross street. That is the
mechanism already recorded for the 2026-12-15 headline5 shape-direction
groups: a diagonal-vs-grid artifact of the detector, not a line off its
street.

## f0a096915878 -- shape-direction (drawing 3.5, z15.9)

Live dark and light captures at z15.9 centred 39.85569,-104.98689 show the
92/LX2/93L/120X bus line on West 88th Avenue. Probe, 471 samples: all are
within 36 px of the guide (median 4 px, worst 19.4); the nearest basemap
road is a median 3.7 px away (worst 22.9); the named street under the line
is West/East 88th Avenue, the same as at the guide. The detector's share
0.201 against 0.20 (ratio 1.01, 612 judged px, resemblance 0.712) is the
nearest-candidate artifact at the threshold, not a line off its street.
Quieted; no code change.

## 96d2c2de589a -- shape-off (drawing 3.5, z15.9)

Live dark and light captures at z15.9 centred 39.76688,-104.85168 show the
37/45/121/153 bus line on East 35th Place / North Newark Street. Probe,
289 samples: 86.5% are within 36 px of the guide (median 3.1 px, worst
61); every sample is within 25.7 px of a basemap road (median 5.2); the
named street under the line is East 35th Place / North Newark Street, the
same as at the guide. The 13.5% farther than the allowance from the guide
is the guide's own offset, not the line leaving its street. Quieted; no
code change.

## 5b45e0c327ba -- shape-off (drawing 4, z16.6)

Live dark and light captures at z16.6 centred 39.70137,-104.98972 show the
0/11/14/0L bus line on West Kentucky Avenue. Probe, 999 samples: 91.6% are
within 36 px of the guide (median 2.3 px, worst 54.1); every sample is
within 20.3 px of a basemap road (median 3); 84 px of line sits on the road
but past the 36 px guide allowance. The named street under the line is
West Kentucky Avenue, the same as at the guide. Quieted; no code change.
