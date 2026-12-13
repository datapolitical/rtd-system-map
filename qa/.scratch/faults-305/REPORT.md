# Issue #305 self-reported faults — job report

- Commit tested: `f559966f455bdcefb61a5bf00d8e3a7a3be37e47` (`feat: map reports its own faults (#305)`)
- Checkout branch: `jobs/498`
- No `npm ci` / `npm install` was run.
- Servers were started by this job only (`PORT=8788`, `LIVE_PORT=8789`, wrappers 4678/4679, `scripts/dev.mjs` 4705/4704) and stopped by those recorded PIDs only. Nothing was killed by port or by name/pattern.

## 1. Fresh real RTD data — `npm run build:data`

- First attempt hit the tool's 120 s timeout at sheet 3 (started 2026-12-13T15:01:19Z) and was rerun in full.
- Full successful run: started 2026-12-13T15:03:22Z, ended 2026-12-13T15:14:10Z, **real 10m47.877s, exit 0**.
- Log line: `Wrote public/data in 599.5 s`
- Checking counts against `2026-12-12T20:18:04.038Z`; web map `System Map v2026 (941d6614b0cf4ece851cad9960e295e7)`, 11 layers.
- Counts (verbatim from log): `13 flexride, 77 stations, 245 landmarks, 104 facilities, 1 boundary, 7519 stops, 118 routes, 9 rail, 67 stations_served, 973 busnames, 4567 streets, 1 terminals, 2 terminals_under, 160 structures`
- `Cut 7427 sheet tiles and unpacked 7733 ground tiles into public/tiles`
- `live-tiles: 16 tiles from routes bounds [-105.58406, 39.4565, -104.66933, 40.20672]`
- `the view: 10/39.71928900/-105.00178900`
- Tracked side-effects of this build left in the worktree for the harness auto-commit: `public/icons/icon-192.png`, `public/icons/icon-512.png`, `public/index.html`, `public/og.png`. `public/data/`, `public/tiles/`, `public/vendor/` are gitignored build output per repo rules.

## 2. Unit test — `node --test test/faults.test.mjs` (exit 1, must-pass criterion NOT met)

Verbatim summary:

```
1..9
# tests 9
# suites 0
# pass 8
# fail 1
# cancelled 0
# skipped 0
# todo 0
# duration_ms 77.070961
```

Passing (8): collector accepts/rounds; collector dedupes by kind+build and alerts on a new kind; collector rate-limits one reporter; collector cooldown; reporter dedupes/caps/rounds; `#304 rule: base drawn but no transit is a gap; no base is not`; tile watcher reports failures and slow tiles; browser family and the off switch.

Failing (1), verbatim key lines:

```
not ok 2 - collector rejects malformed and oversized-field reports, and drops extra fields
  location: '.../test/faults.test.mjs:17:1'
  error: Expected values to be strictly equal:
  + actual - expected
  + { browser: 'safari', centre: [-104.988, 39.739], commit: null, detail: 'TypeError', drawing: '2', kind: 'js-error', ms: null, theme: 'dark', tiles: { loaded: 10, pending: 2 }, viewport: [390, 844], zoom: 12.35 }
  - null
  stack: test/faults.test.mjs:21:10
```

Assertion at `test/faults.test.mjs:21` is `validateReport(good({ commit: 'x'.repeat(65) })) === null`. In `live/src/faults.mjs:51` an over-long commit becomes `str(input.commit, 64)` → `null`, and only `drawing`/`browser` are required (`live/src/faults.mjs:55`), so the report is accepted with `commit: null`. Per instructions, no stash/revert comparison was run and no code was changed.

## 3. Playwright deep faults — `npx playwright test -c qa/playwright.config.mjs faults --grep @deep` (exit 1)

Verbatim summary line: `4 passed (1.4m)`, `6 failed`. Both projects (`phone-light`, `phone-dark`) run every test, sharing one collector server.

| Project | Test | Result | Evidence |
|---|---|---|---|
| phone-light | healthy zoom 8.75 to 16 and back sends no report @deep | FAIL | `tile-failed on a healthy zoom` Expected 0 Received 1 (`faults.spec.mjs:32`) |
| phone-light | injected JS error reaches the collector @deep | PASS | js-error count rose |
| phone-light | injected tile failure reaches the collector @deep | FAIL | poll timeout: Expected > 1, Received 1 (`faults.spec.mjs:48`) |
| phone-light | injected transit gap reaches the collector @deep | FAIL | poll timeout: Expected > 0, Received 0 (`faults.spec.mjs:61`) |
| phone-light | faults=off sends nothing @deep | PASS | js-error count unchanged |
| phone-dark | healthy zoom 8.75 to 16 and back sends no report @deep | PASS | no kind count changed |
| phone-dark | injected JS error reaches the collector @deep | FAIL | poll timeout: Expected > 1, Received 1 (`faults.spec.mjs:40`) |
| phone-dark | injected tile failure reaches the collector @deep | FAIL | poll timeout: Expected > 1, Received 1 (`faults.spec.mjs:48`) |
| phone-dark | injected transit gap reaches the collector @deep | FAIL | poll timeout: Expected > 0, Received 0 (`faults.spec.mjs:61`) |
| phone-dark | faults=off sends nothing @deep | PASS | js-error count unchanged |

### GET /faults counts (verbatim)

- Before the Playwright run: `{"reports":[]}` (total 0).
- After the Playwright run (and unchanged after the screenshots below): **total 3**
  - `tile-failed`: 1
  - `js-error`: 1
  - `stall`: 1
  - `transit-gap`: 0
  - `tile-slow`: 0

Stored reports verbatim (kind, zoom, detail, ms):

```
tile-failed zoom 9.57 centre [-105.002, 39.719] drawing 0 theme light detail "11/426/777.pbf" ms 25
js-error    zoom 10   centre [-105.002, 39.719] drawing 1 theme light detail "TypeError" ms null
stall       zoom 10.5 centre [-105.002, 39.719] drawing 1 theme light detail null ms 5901
```

Interpretation from the evidence (no code changed): the first `tile-failed` arrived during the light healthy zoom, so the later injected tile-failure tests could not raise the count (collector dedupes by kind+build, `commit: null` for all). Symmetrically the dark js-error injection was deduped after the light one passed. `transit-gap` never reached the collector in either project. `faults=off` behaved correctly in both projects.

## 4. Screenshots (qa/.scratch/faults-305/)

Capture log (`capture-log.json`): all three `loaded: true, moving: false`, centre Union Station `[-105.00067, 39.7536]`.

1. `qa/.scratch/faults-305/01-light-union-z13.png` — `/` light phone (iPhone 14 profile, Chromium), Union area, zoom 13.
2. `qa/.scratch/faults-305/02-dark-union-z16.png` — `/` dark phone, Union Station, zoom 16.
3. `qa/.scratch/faults-305/03-healthy-zoom-settled.png` — light phone after a healthy zoom excursion 16 → 8.75 → 13 at Union, settled (loaded, not moving); visually the same settled z13 Union view as (1).

Visually inspected: (1) and (3) show Union Station with A/B/G/N/C/E/W letters, downtown bus streets and the 15TH & 17TH ST card; (2) shows the dark Bus Concourse / Union Station at z16 with A/B/G/N. No blank tiles in any of the three.

## Bottom line

Fresh data built and screenshots look healthy, but the acceptance checks on this commit do **not** all pass: unit test 8 pass / 1 fail (oversized commit), Playwright faults @deep 4 pass / 6 fail across the two projects, with `GET /faults` ending at tile-failed 1, js-error 1, stall 1, transit-gap 0, tile-slow 0.
