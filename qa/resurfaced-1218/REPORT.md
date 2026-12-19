# Five closed fault groups resurfaced in nightly 1654 (2026-12-18)

Nightly job 1654 (branch `mac/nightly-full-20261216`, build `c666612d2`, 2026-12-16)
reported five groups that the findings store had closed. This report re-checks
each one on the live site and classifies it as (a) a real regression, (b)
detector sensitivity, or (c) a crop/timing artifact.

## What was available, and what was not

- The results-repo branch `mac/nightly-full-20261216` and the findings store
  (`/home/myagent/rtd-screen/findings.json`) are not in this job's checkout, so
  the 1654 REPORT text and its crops could not be read directly.
- The group keys were recovered exactly instead: `hashOf(kind|rule|target)` is
  `sha1(...).slice(0,12)` (`qa/screen/nightly.mjs`), and each of the five ids
  matches one and only one key built from the live station data:

  | id | recovered key |
  |---|---|
  | `92b7ef68f4fb` | `label-covered\|LB-02\|B#89` |
  | `043f0e788d24` | `label-under-control\|UI-01\|Westminster#228` |
  | `20a2f1375b79` | `label-under-control\|UI-01\|41st / Fox#227` |
  | `b599af8ebaee` | `label-under-control\|UI-01\|10th / Osage#66` |
  | `4cfe277dc6db` | `label-under-control\|UI-01\|Englewood#60` |

  The number in each target is a station id (89 Union Station, 228 Westminster,
  227 41st / Fox, 66 10th / Osage, 60 Englewood), not a GitHub issue number.
  `gh issue view 89/228/227` resolves to unrelated pull requests and `66/60` to
  unrelated issues, so they give no closure reason for these groups.
- The one repo record that names any of the five is commit `4339058e`
  (2026-12-14, "Guard the paint order..."), which names `B 92b7ef68f4fb` and
  found it non-reproducing at z8.9. The four UI-01 keys have no commit or
  decision record of their own; the nearby UI-01 groups at the same pin views
  were quieted on 2026-12-15 (`docs/decisions/2026-12-15-next3k/m/n/t/u-adjudication.md`,
  `2026-12-15-ui01-names-under-fixed-controls.md`) under id-less targets
  (`name:?@lat,lon`), a different key from these station-named ones.

## Method

- Checkout `5fe967e5` (`jobs/1891`), Node 22.23.5, Playwright Chromium 140
  (SwiftShader software rendering; no GPU on this runner).
- Live base data: `public/data` is the copy of mini's live build
  (`public/data/meta.json`, built 2026-12-17T05:49:30Z).
- `RTD_SITE_URL` was unset, so the live site is the repository's documented
  default (`qa/screen/nightly-config.mjs`, `NIGHTLY.site`). The URL is not
  written here.
- Run: `node qa/screen/run.mjs --url <live site> --set pins --theme both --software
  --out qa/.scratch/recover-1218/browser` (no reinstall; prepared data reused).
  34 views captured (every pinned camera in both themes, plus the five
  phone-screenshot cameras in dark). Every saved rider picture passed the shared
  capture guard, `assertTransitRendered` (`qa/lib/transit-guard.mjs`, transit
  features > 0). Each view was settled by `goTo` (`qa/screen/inpage.mjs`):
  camera within 1e-4, name layer drawn, not moving, style and tiles loaded,
  then map idle.
- The run's own analysis gave 224 findings, 24 of them faults in 20 fault
  groups; the five ids above were then looked up in that output.
- Extra probes at the same cameras, 402x874 (the viewport of the Dec 15 close
  evidence) and at the settled zoom 12.5, used the same capture path
  (`qa/resurfaced-1218/recapture.mjs`).

## Summary

| group | key | reproduced 2026-12-18 | classification |
|---|---|---|---|
| `92b7ef68f4fb` | `label-covered\|LB-02\|B#89` | no | **(c) crop/timing artifact** |
| `043f0e788d24` | `label-under-control\|UI-01\|Westminster#228` | yes, `pin-p05-wm` dark | **(b) detector sensitivity** |
| `20a2f1375b79` | `label-under-control\|UI-01\|41st / Fox#227` | yes, `pin-p14-rotated` dark | **(c) crop/framing artifact** |
| `b599af8ebaee` | `label-under-control\|UI-01\|10th / Osage#66` | yes, `pin-p05-osage` dark | **(b) detector sensitivity** |
| `4cfe277dc6db` | `label-under-control\|UI-01\|Englewood#60` | yes, `pin-p05-eng` dark | **(b) detector sensitivity** |

No group is classified (a): none shows a fault that is new against its close
evidence. All five are dark-theme instances; the light theme raised none of
them. Priorities are notes: none is a new rider-facing break or a launch
blocker, though the UI-01 occlusions are real in their framed views.

## 92b7ef68f4fb - label-covered, B#89 (B line chip at Union Station)

**Classification: (c) crop/timing artifact.** Not present in the current run.

- At settled zooms the chip measures `coveredPx` 0.00: `pin-p01-8.9` (z8.9)
  and a probe at z12.5, the settled zoom inside drawing 2.
- At the band-edge zooms it measures covered: 0.37 at z12.8489 (402x874) and
  0.39 at z12.85 (`pin-p05-osage`), `coveredBy` bus 1.0, all letters hit. These
  zooms are inside the drawing crossfade (`LETTER_FADE` 0.5,
  `public/js/sheets/style.js`), where the neighbouring drawing's bus line
  paints over the fading chip.
- The current detector skips exactly those captures: `settled()` in
  `qa/screen/detect/label-covered.mjs` (commit `ba6a3e38`, 2026-12-16) was not
  in nightly 1654's build `c666612d`, so 1654 could report the group.
- Close evidence `4339058e` also found the z8.9 pins clean.
- Rider consequence: none at a settled zoom. The bus-over-chip overlap exists
  only during the band-edge fade.

PNGs: `qa/resurfaced-1218/side-B-89.png`,
`qa/resurfaced-1218/png/now-B-89-z12.5-settled-dark.png`,
`qa/resurfaced-1218/png/now-shot1-z12.8489-874-dark.png`,
`qa/screen-covered7/after-z8.9-dark.png` (before).

## 043f0e788d24 - label-under-control, Westminster#228

**Classification: (b) detector sensitivity.**

- Reproduced at `pin-p05-wm`, dark, z11.1: hidden 0.809 by `#finder`
  (under share 0.883), box `[4.3, 42.7, 66, 8.3]`. The rider picture shows only
  the start of the name under the search bar; the map-alone panel shows
  "Westminster" whole.
- The same pin view was judged a true fault in the 2026-12-12 pin audit
  (`qa/screen/notes/look/judge-key.json`, item `j02`, source "pin p05-wm",
  kind label-under-control, fault true; crop
  `qa/screen/notes/look/judge-crops/j02-rider.png` shows the search bar over the
  label box). The pin has been in `qa/screen/pins.json` since 2026-12-11.
- At the Dec 15 close-evidence camera (shot-5, z10.84, 402x874) Westminster is
  readable both before (`qa/ui01-capture/7cba91b8c041.png`) and now (hidden
  0.00 at the same camera), so nothing changed at the view the closure used.
  The group lives at the deliberately shifted `p05-wm` framing.
- Rider consequence: at that framing the search bar covers most of the name;
  at the opening view it does not. Priority: note.

PNGs: `qa/resurfaced-1218/side-Westminster-228-close-view.png`,
`qa/resurfaced-1218/side-Westminster-228-crop.png`,
`qa/resurfaced-1218/png/now-Westminster-228-p05wm-dark.png`,
`qa/resurfaced-1218/png/now-Westminster-228-p05wm-crop.png`,
`qa/resurfaced-1218/png/now-Westminster-228-shot5-z10.84-dark.png`,
`qa/ui01-capture/7cba91b8c041.png` (before).

## 20a2f1375b79 - label-under-control, 41st / Fox#227

**Classification: (c) crop/framing artifact.**

- Reproduced at `pin-p14-rotated`, dark, z12.8489, 402x654 (`phone-bars`):
  hidden 0.817 by `#live-controls` (under share 1), box
  `[154.3, 67, 54.7, 10.7]`.
- At the same camera and theme on a 402x874 screen: hidden 0.00. At the settled
  zoom z12.5 on the same camera: hidden 0.00. At other z12.85 cameras
  (`pin-p05-osage`, `pin-p06-12.85`): hidden 0.00.
- The label sits at the same map point in all of these; only the shorter
  654-px screen puts it under the live controls. The crop's map-alone panel
  also shows the name double-drawn, the band-edge crossfade copy.
- Rider consequence: none on the standard phone screen; the finding is a
  property of the 654-px framing.

PNGs: `qa/resurfaced-1218/side-41st-Fox-227.png`,
`qa/resurfaced-1218/png/now-41st-Fox-227-p14-z12.8489-dark.png`,
`qa/resurfaced-1218/png/now-41st-Fox-227-crop.png`,
`qa/resurfaced-1218/png/now-shot1-z12.8489-874-dark.png`,
`qa/ui01-capture/d7b9e482d5d5.png` (before).

## b599af8ebaee - label-under-control, 10th / Osage#66

**Classification: (b) detector sensitivity.**

- Reproduced at `pin-p05-osage`, dark, z12.85: hidden 0.442 by `#credit`
  (under share 0.96), box `[87.7, 842.3, 34, 24.7]`. The crop shows the name
  behind the credit line; the map-alone panel shows it readable.
- The `p05-osage` pin has existed since 2026-12-11 and targets 10th / Osage;
  the phone screenshot it comes from records "10th / Osage under the
  attribution" (`qa/screen/pins.json`, shot-1), so the framing and the
  occlusion predate the closure. The 2026-12-15 decision for the related UI-01
  group at the same camera (`2026-12-15-next3m-adjudication.md`, group
  `87acfd2e1061`) called it transient and quieted it, but only under its
  id-less key.
- The capture is in a band-edge crossfade (labels double-drawn), so part of the
  hidden share may be the fading copy; the pin's own note names the same
  occlusion before the crossfade existed.
- Rider consequence: at this framing the name sits on the credit line, partly
  dimmed. Priority: note.

PNGs: `qa/resurfaced-1218/side-10th-Osage-66.png`,
`qa/resurfaced-1218/png/now-10th-Osage-66-p05osage-dark.png`,
`qa/resurfaced-1218/png/now-10th-Osage-66-crop.png`,
`qa/ui01-capture/d7b9e482d5d5.png` (before).

## 4cfe277dc6db - label-under-control, Englewood#60

**Classification: (b) detector sensitivity.**

- Reproduced at `pin-p05-eng`, dark, z11.1: hidden 0.92 by `#credit`
  (under share 1), box `[102.3, 848.7, 56.7, 10.3]`. The crop shows the name
  behind the credit line; the map-alone panel shows it readable.
- The `p05-eng` pin has existed since 2026-12-11 for "Englewood under the
  attribution line" (`qa/screen/pins.json`), so the occlusion predates the
  closure.
- At the Dec 15 close-evidence camera (shot-5, z10.84, 402x874) Englewood is
  readable both before (`qa/ui01-capture/7cba91b8c041.png`) and now (hidden
  0.00 at the same camera); nothing changed at the view the closure used.
- Rider consequence: at this framing the name sits on the credit line. Priority:
  note.

PNGs: `qa/resurfaced-1218/side-Englewood-60.png`,
`qa/resurfaced-1218/png/now-Englewood-60-p05eng-dark.png`,
`qa/resurfaced-1218/png/now-Englewood-60-crop.png`,
`qa/ui01-capture/7cba91b8c041.png` (before).

## What was not measured

- The exact 1654 worst instance (view, theme) per group: the pack was not
  available. The current worst instance from the 2026-12-18 run is used above.
- Human review: the pictures were read directly by the agent, not by a person.
- Whether a fading crossfade copy or the primary copy causes each UI-01
  occlusion: the records do not separate the two copies. The classifications
  above therefore lean on same-camera/same-viewport probes and on pre-closure
  records where they exist.

## Files

- `qa/resurfaced-1218/REPORT.md` (this report)
- `qa/resurfaced-1218/side-*.png` - six before/now composites
- `qa/resurfaced-1218/png/now-*.png` - the now captures and detector crops
  named above
- `qa/resurfaced-1218/recapture.mjs`, `compose.mjs`, `pairs.json` - how the
  extra captures and composites were made
