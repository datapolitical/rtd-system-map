# Draft issues from #959 measurement

These are drafts only. GitHub filing/posting was out of scope for this agent
run, so nothing here has been posted. Evidence for every draft is in
[REPORT.md](REPORT.md) and [raw.json](raw.json), measured on the live deploy
manifest `a732fdbe32916ccce1ae8e591a9cca5c78eded9f` on 2026-12-19 with the
`iPhone 14` 390x844 DPR3 Chromium profile and CPU 4x. Runner had no GPU
(SwiftShader software WebGL): frame-gap numbers are not reliable there; the
budgets cited below are first-party JS/map-API time, which is independent of
the GPU.

One draft per failing gesture follows, as #959's Done when asks.

---

## Draft 1 — Smooth: downtown pan runs first-party camera/settling work over the 50 ms and one-frame budgets

Labels: `smooth`, `performance` (add milestone when filed).
Estimate: 60 min of agent time.

**What.** The #959 live measurement of the scripted 340 px downtown pan
(z14, 390x844 phone, CPU 4x) fails DESIGN.md "Smooth in use": during a pan no
task of ours over 50 ms, and once it stops the settling work stays under one
frame.

**Measured (3 runs light + 3 dark, all at 4x):**

- During motion, `faults.js counts` (`public/js/sheets/faults.js:100`) runs on
  every moving render (`map.on('render')` while `map.isMoving()`) and calls
  `getStyle()` once and `queryRenderedFeatures()` three times (base/rail/bus).
  Across 25–28 moving renders it cost 1.57–1.74 s of first-party-initiated API
  time per run: 60.4–63.6 ms average per moving render, max single
  `queryRenderedFeatures` 69.3 ms. That is over the 50 ms budget on every
  moving render.
- After motion stops, `namesOffChrome`/`namesOffChromeFor` (`main.js:975` /
  `935`) and `townsOnScreen` (`main.js:888`) run on `moveend`/`idle` and spend
  1.20–1.60 s per run in `querySourceFeatures`, `queryRenderedFeatures`,
  `project` and `setFilter`; largest single call 79.3 ms (`setFilter`). This is
  far over one frame (16.7 ms; the refresh budget is 16 ms at 4x).
- First-party Long Animation Frame attribution reports 0 "ours" long tasks
  because the work runs inside MapLibre frame callbacks; CPU profile inclusive
  stack time names `Mi`/`yu` (`namesOffChrome`/`namesOffChromeFor`) 1.33–1.38 s
  and `counts` 1.51–1.69 s per pan run.
- Frame pacing itself is unmeasured (no GPU on the runner; idle baseline
  433–667 ms/frame). Endpoint: `shots/pan-downtown-light-1.png`.

**Candidate causes (not prescriptive).** `faults.js counts()` rebuilds the
layer list from `map.getStyle()` and runs three full
`queryRenderedFeatures({layers})` queries on every moving frame; the label
collision handlers rescan source features and rewrite filters on every
`moveend`/`idle`, including passes where no relevant label changed.

**Done when.**

- During the scripted 340 px downtown pan at 4x, no first-party-initiated
  work (including map API calls made by our listeners) exceeds 50 ms per
  moving frame, and the post-move settling work completes within one frame
  (<=16.7 ms, measured the same way as `qa/959-smooth/measure.mjs`).
- The fault watcher still samples moving renders per DESIGN.md "Fault
  reports" (#305/#304 transit-gap rule still works).
- `qa/959-smooth/REPORT.md` is rerun on the live site and the pan row passes
  (real-GPU frame pacing can stay separately noted if the runner has no GPU).

**Repro.** `node qa/959-smooth/measure.mjs --runs 3 --themes light,dark --only pan-downtown --out qa/959-smooth/raw.json`.

---

## Draft 2 — Smooth: pinch-zoom at Union Station exceeds per-frame and settling budgets

Labels: `smooth`, `performance`.
Estimate: 45 min of agent time.

**What.** In the #959 live measurement, the scripted pinch from z10 to z16.31
at Union Station (390x844 phone, CPU 4x) fails the "Smooth in use" budgets:
during the zoom first-party-initiated work averages 48–68 ms per moving
render, and settling work after it stops is 1.25–1.67 s per run.

**Measured (3 runs light + 3 dark, 4x):**

- 5 moving renders per run (touch events `down 4 / move 18 / up 4`, zoom
  delta +6.31, centre stationary, no errors): the fault watcher spent
  286–339 ms light / 194–286 ms dark in map API calls, 48.1–67.7 ms average
  per moving render; max single call 62.5 ms (`getStyle` while moving) and
  64.9 ms (`querySourceFeatures` after motion).
- Post-move settling (`namesOffChrome`/`namesOffChromeFor`, `townsOnScreen`,
  `streetsOnScreen`) spent 1.25–1.67 s per run in `querySourceFeatures`,
  `queryRenderedFeatures`, `project` and `setFilter`; max single call 64.9 ms.
  Inclusive profile stack on run 1: `Mi`/`yu` 964–966 ms light, `counts`
  239 ms.
- First-party LoAF "ours" long tasks: 0 (all nested inside
  `/vendor/maplibre-gl.mjs FrameRequestCallback`); first-party LoAF script
  time 13–32 ms per run.
- Frame pacing unmeasured (no GPU; idle median gap 700–767 ms). Endpoint:
  `shots/pinch-union-dark-1.png`.

**Done when.**

- During the z10 -> z16.31 pinch at Union Station at 4x, no
  first-party-initiated work exceeds 50 ms per moving render, and post-move
  settling completes within one frame (<=16.7 ms), measured with
  `qa/959-smooth/measure.mjs`.
- #305 fault watching still samples moving renders without regressing the
  transit-gap rule.
- `qa/959-smooth/REPORT.md` rerun on the live site marks `pinch-union` pass
  (with real-GPU frame pacing noted separately if still unavailable).

**Repro.** `node qa/959-smooth/measure.mjs --runs 3 --themes light,dark --only pinch-union --out qa/959-smooth/raw.json`.

---

## Draft 3 — Smooth: pinch-zoom at Alameda/Broadway runs >1 s of settling work (max single call 86 ms)

Labels: `smooth`, `performance`.
Estimate: 45 min of agent time.

**What.** The #959 live measurement of the scripted pinch from z10 to z16.31
at W Alameda Ave & S Broadway (390x844 phone, CPU 4x) fails the one-frame
settling and 50 ms per-task budgets.

**Measured (3 runs light + 3 dark, 4x):**

- Zoom delta +6.31, centre stationary, `down 4 / move 18 / up 4`, no page
  errors. 5–6 moving renders per run: fault watcher (`faults.js counts`)
  spent 187–294 ms total (37.3–58.9 ms average per moving render), max single
  moving call 51.5 ms (`getStyle`).
- Post-move settling spent 0.79–1.52 s per run in map API calls; largest
  single call 86.2 ms (`setFilter`). Inclusive profile stack on run 1:
  `Mi`/`yu` 936 ms, `counts` 202 ms.
- 0 first-party LoAF "ours" long tasks; first-party LoAF script 13–51 ms per
  run (nested in MapLibre frame callbacks). Frame pacing unmeasured (no GPU;
  idle median gap 700–717 ms). Endpoint:
  `shots/pinch-alameda-light-1.png`.

**Done when.**

- At 4x, pinching z10 -> z16.31 at Alameda/Broadway runs no >50 ms
  first-party-initiated work per moving render and settles within one frame
  (<=16.7 ms), measured by `qa/959-smooth/measure.mjs`.
- #305 fault reporting still works; `qa/959-smooth/REPORT.md` rerun marks
  `pinch-alameda` pass.

**Repro.** `node qa/959-smooth/measure.mjs --runs 3 --themes light,dark --only pinch-alameda --out qa/959-smooth/raw.json`.

---

## Draft 4 — Smooth: fling exceeds 50 ms per moving frame and one-frame settling (inertia not exercised on no-GPU runner)

Labels: `smooth`, `performance`.
Estimate: 45 min of agent time.

**What.** In the #959 live measurement, the scripted fling (7 pointer moves
over 290 px, release, z14 downtown, 390x844 phone, CPU 4x) fails the
"Smooth in use" per-task and settling budgets at 4x.

**Measured (3 runs light + 3 dark, 4x):**

- During motion (17–19 moving renders per run; moved 0.01245 deg, zoom delta 0,
  no errors), the fault watcher spent 1.06–1.25 s per run in map API calls:
  61.2–65.5 ms average per moving render; max single call 60.3 ms
  (`queryRenderedFeatures` moving).
- Post-move settling spent 1.17–1.61 s per run; max single call 68.8 ms
  (`setFilter`). Inclusive profile stack on run 1: `Mi`/`yu`
  1.41–1.76 s, `counts` 1.19–1.20 s.
- 0 first-party LoAF "ours" long tasks; LoAF script time 41–52 ms per run.
- **Limitation:** on the no-GPU runner each pointer move takes ~1 s, beyond
  MapLibre's inertia window, so release showed `glideDeg: 0` in all runs. This
  draft covers the measured drag work; real fling inertia still needs a
  real-GPU/phone run. Frame pacing is unmeasured here (idle 683 ms/frame).
  Endpoint: `shots/fling-light-1.png`.

**Done when.**

- At 4x, the fling's moving renders and post-move settling stay within the
  same budgets (<=50 ms first-party-initiated work per moving render; settling
  <=16.7 ms after release), measured by `qa/959-smooth/measure.mjs`.
- Fling inertia is also measured on a real-GPU/phone profile (or a faster
  input path) and does not add an over-budget first-party task.
- `qa/959-smooth/REPORT.md` rerun marks `fling` pass for the measurable
  budgets.

**Repro.** `node qa/959-smooth/measure.mjs --runs 3 --themes light,dark --only fling --out qa/959-smooth/raw.json`.

---

## Draft 5 — Smooth: theme switch blocks first-party main-thread script for 0.8–1.3 s at 4x

Labels: `smooth`, `performance`.
Estimate: 45 min of agent time.

**What.** In the #959 live measurement, tapping the theme button (dark/light
switch) at 390x844 with CPU 4x blocks the main thread with first-party script
for 835–1288 ms in a single click task. DESIGN.md "Smooth in use" says the
map never makes a rider wait, and the Smooth gate fails on a tap that does not
answer at once.

**Measured (3 runs each direction, 4x):**

- Light -> dark: `/js/sheets/first.js` event listener
  `BUTTON#theme-toggle.onclick` runs 835 / 904 ms (runs 2–3; run 1's
  overlapping long-task entry records 920 ms). Direct `map.setStyle` call
  820–833 ms; profile `fi` (changeTheme) 862.5 ms on stack, `P.M.serialize`
  836.9 ms.
- Dark -> light: same listener 1273 / 1288 / 1266 ms; direct `map.setStyle`
  1182–1204 ms; profile `fi` 1211.5 ms, `P.M.serialize` 952.2 ms.
- Top three browser long tasks in the whole sweep are these clicks:
  1945 ms (light #1), 1291 ms (dark #2), 1276 ms (dark #1).
- Click -> `data-theme` -> map `idle`/style loaded took 10.6–12.5 s under
  SwiftShader software GL; the 0.8–1.3 s click block is JS/map work and is
  independent of the missing GPU (the endpoint captures show the theme fully
  applied: `shots/theme-switch-light-1.png`, `shots/theme-switch-dark-1.png`).
- Cause location: `changeTheme` in `public/js/sheets/main.js:410` calls
  `map.setStyle(mapStyle(next))` synchronously in the click handler.

**Done when.**

- At 4x, tapping the theme toggle produces no >50 ms first-party long task
  (the click task's first-party script and map call work are under 50 ms) and
  the new theme is applied without a main-thread block; measured by
  `qa/959-smooth/measure.mjs --only theme-switch` or an equivalent profile.
- The theme switch still preserves camera/card/route selection (comment in
  `main.js`) and both themes still render correctly.
- `qa/959-smooth/REPORT.md` rerun on the live site marks `theme-switch` pass
  (with real-GPU frame pacing noted separately if unavailable).

**Repro.** `node qa/959-smooth/measure.mjs --runs 3 --themes light,dark --only theme-switch --out qa/959-smooth/raw.json`.
