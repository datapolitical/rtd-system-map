# Main checks triage: faults.spec and the tap checks

Branch: `mini/main-checks-triage` (PR #940). This supersedes the first-pass
triage notes, which read the fault tests as reporter bugs before the collector
was healthy.

## Result

| Run | Passed | Failed |
|---|---|---|
| main baseline (before this branch) | 70 | 32 |
| this branch, full `qa/checks`, both themes | 95 | 7 |

Every failure in the faults group and the tap group listed in the task is
fixed. The 7 left are the out-of-scope groups: lowzoom-names (2), the
continuous zoom sweep (2) and zoom-handoff cold pinch/ease (3). No failure on
this branch is new against the baseline.

## What was actually wrong

### faults.spec: all ten failed at `GET /faults`

The tests never reached their assertions: `GET /faults` returned non-OK, so
the reporter was not the first problem.

- **The collector hung.** `functions/faults.js` forwarded every request to the
  Live relay. Under `npm run dev` the relay binding exists but the relay Worker
  is not running; a POST to it never answered (measured: curl gave up after
  15 s). workerd keeps the response open while that subrequest is pending, so a
  timeout race did not help. Local requests now answer from the in-memory copy
  directly. A relay that answers 5xx also falls back; a 429 is kept. Deployed
  hosts still forward to the relay, and the in-memory fallback is unchanged.
- **The transit-gap detector could never fire.** `watchMap` tested
  `source === 'ground'` for the base map, but `main.js` copies the ground
  source per drawing as `ground-<drawing>`. The base count was always 0, so
  "base drawn, no transit" was never true. It now matches the source family.

### faults.spec: test changes

- A unique `RUN_ID` per run is kept, and counts are filtered by the test's
  commit, so the collector's kind+build dedupe cannot cross-contaminate tests.
- The fixed 500 ms wait is gone. The test waits for the reporter's ready
  global, then for the manifest request (the commit is held in a closure in
  `main.js`, so this is the only observable signal), and for the opening view
  to draw before injecting a gap.
- The tile-failure test no longer calls `window.__faultReporter.report()`
  itself. It fails tiles at the page fetch that the map's `early:` protocol
  really uses, so `watchTiles` reports a genuine failed tile.
- `main.js` was left alone on the load path: the deploy-manifest await was
  reverted and the commit handling moved into the test.

### The tap checks

- **Key.** The panel body is a dynamic import and the time chooser comes from
  the directory. It was revealed before that content arrived, so it grew by
  about 200 px and moved the close button out from under the tap. It now waits
  for both, builds the body, then reveals. While open, the panel's outer box is
  kept fixed, so a rebuild (for example at the handoff's rest settle) scrolls
  instead of moving the close button.
- **Two rapid touch taps.** An intermittent uncaught MapLibre
  `TypeError: Cannot read properties of undefined (reading 'updateData')`.
  A symbol bucket that was empty when uploaded can gain symbols later in the
  same frame while the drawing handoff makes a layer visible; its dynamic
  layout buffer does not exist. `scripts/vendor.mjs` now adds a guarded
  `?.updateData` with a strict pattern check, like the existing pmtiles
  rewrite. Such a bucket has no GPU buffers at all, so nothing drawable is
  lost. 10/10 repeats pass.

## Verification

- `npx playwright test -c qa/playwright.config.mjs qa/checks` on the branch,
  both themes, after `npm run build:sheets`: 95 passed, 7 failed (groups above).
- `key.spec.mjs --repeat-each 10`: 40 passed.
- `steps.spec.mjs --grep "two rapid touch taps" --repeat-each 10` (phone-dark):
  10 passed.
- `npm run check:recall`: nothing worse than baseline.

## Out of scope here

- lowzoom-names: lowest-zoom names over bus streets, "bus 12 selected".
- steps.spec.mjs:131 continuous zoom sweep (drawing handoff owners).
- zoom-handoff cold pinch/ease at Alameda and Boulder.

## 2026-12-20: the lowzoom-names timeout is a runner budget, not #996

Re-examined because the timeout was attributed to #996. All runs were command
jobs on GitHub's Linux runner (SwiftShader), with the live build and
`npm run build:sheets` first, as the full checks job does.

- The handoff is not stuck: at the regional view (z8.9) it switches to drawing
  0 in about 2.5 s, and every `goTo` condition (`there`, `drawn`, not moving,
  style, tiles, loaded) clears.
- A bounded regional, phone-light capture (no assertion tail) measured, 2
  repeats each in one job:
  - handoff before #996 (`f026f9b45^`): 110.2 s, 109.9 s
  - handoff with #996: 118.4 s, 115.7 s
  - the same capture in another run: 66 s
  So #996 costs about 5%, and the absolute cost is runner- and load-dependent.
- Where a 66 s capture goes: 9 screenshots at 5-6 s each (~50 s), 9 repaints at
  1.4-2.4 s each (~15 s), `goTo` ~7 s, `measureView` ~7 s. The spec's limit is
  120 s, and `measureView` plus the name/occlusion assertions add ~13 s, so both
  the before and after handoff sit at or over the limit. One unbounded capture
  job also stalled past 15 minutes, so occasional SwiftShader stalls add to the
  margin problem.
- The 2026-12-18 triage above already lists lowzoom-names among the 7
  out-of-scope failures, before #996.

A harness fix was tried and rejected: `repaint()` waited for one rendered frame
instead of map `idle`. The paint-only captures were pixel-identical (4/4 cases:
light/dark x regional/district, 0 differing channels), but the real
lowzoom-names spec then failed 5 of 6 phone-light cases (a rail-core assertion
on district phone-bars, and 120 s timeouts on regional phone and the bus 12
case). The idle wait is therefore required for correct placement and tiles, and
the change was dropped. `npm run check:recall` on the same branch stayed at
"nothing worse than baseline.json".

Recommendation: run this pixel spec where it has a real GPU (macOS/metal
runner) or give it a software-GL budget deliberately; do not raise the timeout
blindly and do not remove the idle wait.

### Re-measured with the transit guard on (job 2346)

The numbers above were taken before `openPage` asserted that the map drew
anything. Re-ran the same bounded regional, phone-light capture on the
2026-12-20 build, served by `npm run dev` with the stale `#poster` stamp
stripped, and the guard confirmed transit drew:

- `openPage` (transit asserted, one painted frame): 4.9 s
- `captureView`: **62.5 s**, 22 labels, drawing sheet 0 (the regional view's
  expected drawing; recorded as `drawingOnScreen` then, now `drawingSheet`; it
  is the sheet id, not a feature count)
- the test passed in 1.2 min

That is the 66 s case again, so the conclusion is unchanged: the cost is
runner- and load-dependent, not #996, and the 120 s spec limit is tight once
`measureView` and the assertions are added. A two-repeat run that also did an
unbounded `measureView` did not finish in the 24-minute job budget, the same
occasional SwiftShader stall noted above.

