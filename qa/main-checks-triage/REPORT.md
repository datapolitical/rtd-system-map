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
