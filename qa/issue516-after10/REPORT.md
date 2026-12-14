# Issue #516 — downtown bus lines: sweep bound shipped, rounding cut remains (after10)

Branch `mac/516-auto-downtown-bus-lines-drawn-12140502` at `868ac8cb`
(base `bac8126d`). `gh` is blocked in this job (401), so the issue text
could not be re-read; this report works from the issue title, the
before/after evidence already in `qa/issue516-before` … `after9`, and
PR #629 (`c292fb18`, already on main: corner cap + sweep bound by rail
clearance + unslivered split fix).**Verdict: not done. One mechanism
shipped (turnaround sweeps bounded in metres); the sheet-3 rounding
cut at tight turns is measured and understood but not shipped —
holding turns there drops Champa St's street name at zoom 14 in the
built lettering plan. Remainder below is specific.**

## Method

Same as `qa/issue516-before/REPORT.md`: bbox lon −105.02…−104.96,
lat 39.70…39.77; every `routes.geojson` bus vertex (4,181 pts,
42 routes) vs nearest drawn segment carrying its route
(`streets.geojson`, `sheet-3`, `sheet-4`); equirectangular metres at
lat 39.735. Script reproduced the before numbers exactly as a control
(streets 69, sheet-3 245 >20 m on the Dec-12 copy), then
`npm run sheets` / `npm run build:sheets` rebuilt drawings from the
on-disk streets/routes (no `npm ci`, no fresh RTD download).

## Results (sheet 3 = zoom 14 is where the downtown offset lives)

| reference | median | mean | p90 | >20 m | notes |
|---|---|---|---|---|---|
| streets | 0.0 m | 1.1 m | 0.5 m | 69 | unchanged (loops only) |
| sheet-3 before (#629 base) | 4.0 m | 7.3 m | 14.4 m | 225 | `analysis-before.json` |
| **sheet-3 after (this change)** | **4.0 m** | **7.3 m** | **14.4 m** | **223** | `analysis.json` |
| sheet-4 before = after | 1.5 m | 4.0 m | 8.0 m | 78 | unchanged |

Named sheet-3 clusters, before → after (diag on the real pipeline,
same numbers in the full measurement):

- **FreeRide at Union Station: 48.9 m → 30.5 m** (2 GTFS points
  still >20 m, at the northern apex). The sweep that redrew this
  street was bounded by the rail clearance in pixels (14.4 px
  ≈ 53 m at zoom 14); it is now bounded by `busSweepMetres` (20 m)
  at the `arced` call site (`scripts/lib/sheets.mjs`, `railClear`
  split from the `along` argument). Test:
  `on sheet 3 a turnaround sweep stays within metres of its street…`
  — fails without the bound (drawn strays 9.74 px), passes with it.
- Downing/29th (28/38): **37.8 m → 37.8 m, unchanged.** Diagnosis
  (after4, confirmed here): displacement enters in the sheet-3
  cell rounding (`rounded` ±7 px moving average cuts the tight
  multi-point turn by ~17 m) *before* `arced`; even a 6 m sweep
  bound only reaches 20.0 m total. See "Rounding" below.
- 0/0L/11/14 at I-25 & Broadway: 38.0 m, unchanged (station
  turnaround gathered by `unringed` — by design there).
- Speer/Broadway + Speer diagonal (3L/83D/83L): 37.7 m/35.5 m,
  unchanged (`far` centreline, #81). FF/RX at Brighton:
  39.7 m, unchanged (same `far` mechanism).
- Terminal loops (1/10/20/23: 124 m; route 8: 55 m): unchanged —
  the #82 readable-geometry simplification (turn drawn at the
  junction; no stops on either loop). FreeRide at Civic Center:
  27.7 m, unchanged (loop drawn as its short end, #82).

## Rounding: measured, not shipped

`rounded()` at sheet 3's merge distance (7 px) cuts an L corner
3.5 px inside it (≈13 m); Downing's tight turn loses ~17 m there
before any sweep. Holding points where the path turns >60° over
±5 px (each arm averaged separately) fixed the named clusters on
sheet 3 (diag, real data): >20 m points 225 → 175–178,
Downing 37.8 → 7.4–8.9 m, FreeRide/Union 48.9 → 18–21 m,
0/11 at I-25 38.0 → 17.0 m, Speer unchanged at 37.7 m baseline.
A displacement-cap variant (≤1.5 px of travel) was similar
(181 points; Downing 16.1 m).

Both variants were reverted after full-suite checks:

- **Strip/station/handover fixtures flip.** Holding corners
  lengthens bent sides, so sliver rules keep the other leg:
  monaco-strip and route-483 fixtures (route 153 loses source
  coverage), station-ways at zoom 12 (route 35 reaches 229 m,
  not <185 m), street-handover. At base code all 24 of those
  tests pass; with the hold they fail. Scoping the hold to
  zoom 14–15 and to the whole-street rounding site fixed the
  fixtures (159/159) — but in the *built* lettering plan
  Champa St then has **no street-name stop at zoom 14**
  (the wider drawing's handover gives way to the shifted
  route list; name present at 15/16 only) and route 38's list
  moves 42 px at zoom 14. A lost street name downtown is not
  an acceptable trade for the corner cut (Principles 1–2:
  accuracy first, but a name a rider was given is not ours
  to spend silently). The intermediate commits on this branch
  (`343c2352`…`bbb448ae`) show the variants; `868ac8cb` removes
  the hold. Fixing this needs the lettering/street-name
  placement to tolerate the held geometry (or the hold applied
  after name placement) — a follow-up, not a silent pin change.
- One pin did move under the shipped sweep bound alone:
  W 53rd Ave's street-name anchor at zoom 14 moved 4.5 px
  along its street; the label is present at 14 and carries to
  16 in the built plan, so its pin in
  `test/lettering-plan.test.mjs` moved to the new anchor.

## Pictures (phone 390×844, Chromium, real built data)

Served from this worktree on the assigned port with a small
Range-capable static server (wrangler dev here ignores `Range`
for `.pmtiles`, which blanks the map — 0 rendered features;
the static server returns 206 and the map paints). 12 captures,
cameras exact, 0 page errors; five committed. Read by eye:

- `union-z14-dark.png`, `union-z14-light.png` — FreeRide's thin
  line now reaches its northern apex kink north-west of the
  hall (was cut inside the loop at 57.8 m before #629, 48.9 m
  after it, 30.5 m now) instead of diving straight to the bar.
- `downing-z14-dark.png` — route 38's diagonal still meets
  Downing with the small cut/hook at the junction: the rounding
  remainder above, visible and honestly unfixed.
- `civic-z14-dark.png`, `speer-z14-dark.png` — packs clean;
  Speer diagonal crosses Broadway/Lincoln on its `far`
  centreline with the lens pieces at the crossings (pre-existing).

## Tests

- New: the sweep-bound test (fails without the fix: 9.74 px).
- Full `npm test` on the final build: **1741 tests, 1737 pass,
  1 fail, 3 skipped** (`test.log`). The one failure is
  `the front page asks at once for what its opening view needs`
  (pages data-early) — the known runner-noise family from
  after9: the poster capture on this runner mixes tile zooms.
  Control: on HEAD's committed `index.html` that test passes
  and the sketch-timings test fails instead (12/13); the built
  index flips which one fails. `og.png` hash is identical
  (`b113c1cca8`) across every build in this job.
- Lettering plan (real data): 36/36 pass, including the three
  carry pins above.

## Unmet / next step for #516

1. **Rounding cut at tight turns (Downing/29th 37.8 m; the rest
   of sheet-3's 223 points >20 m is loops 75, far-centreline
   ~86, this cut, station gathering).** Needs held turns +
   lettering that keeps Champa St's name at zoom 14 (investigate
   `carryNames`/handover with wider drawings, or hold after name
   placement). Evidence above: diag numbers, fixture names.
2. Far-centreline (#81) and loop simplification (#82) clusters
   are deliberate design tradeoffs already on main; changing
   them is a product call, not this fix.
3. `gh` was blocked (401), so the issue's own Done-when could
   not be re-read; if it names the rounding cut explicitly,
   item 1 is the remaining work. No `Fixes #516` is claimed.
