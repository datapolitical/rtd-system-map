# Stray-stop recall diagnosis: why the default scan catches 0/5

Diagnosis only: no detector code was changed. Run 2026-12-18 on branch
`jobs/1874`, checkout `4b0d987d0099a8ddf6f90bf64a0ae88fc887a4f7`, against the
frozen fixture `430ea4a` (`430ea4a2997442beef0a812c1ba1b371196c827c`, the
`plant_on` build), seed 1, 5 plants of each kind, dark theme.

## Summary

The `stray-stop` detector is not blind. `markFaults` catches all five plants
at the place each was planted, at both z17 (133-152 px from the stop's own
route line) and z16 (66-76 px), against its 50 px threshold. The default scan
catches 0/5 because it never looks there: the report's 22 places are 23,000 to
62,000 px away from every plant, none of the 22 frames contains any plant, and
the marks check runs only at z17 among those places. The plant point itself is
added as a 23rd place, but tagged `where: 'planted'`, and `PIPELINE` counts
only `district`, `busiest` and `seeded`. So every plant is `looking: true,
pipeline: false`.

This is the sampling gap `qa/recall/README.md` already describes ("label, mark
and street checks run at 22 places, not the whole district"), not a threshold,
allow-list or quiet rule.

## Commands and real exit codes

No `npm ci` was run: this runner's checkout already had the repo's packages
installed, and the job environment forbids installs. The harness downloaded
and sha256-checked fixture `430ea4a` itself (`qa/recall/recall.mjs:71-87`).

| command | exit | output |
|---|---:|---|
| `npm run check:recall -- --fixtures 430ea4a` | **1** | `qa/.scratch/recall-diag/recall.log` |
| `node qa/.scratch/recall-diag/diag.mjs` | 0 | `diag.json`, `diag.log` |
| `node qa/.scratch/recall-diag/district-stops.mjs` | 0 | `district-stops.json`, `district-stops.log` |
| `node qa/.scratch/recall-diag/classify-clean.mjs` | 0 | `classify-clean.json`, `classify-clean.log` |
| `node qa/.scratch/recall-diag/variants.mjs` | 0 | `variants.json`, `variants.log` |
| `node qa/.scratch/recall-diag/street-rule.mjs` | 0 | `street-rule.json`, `street-rule.log` |
| `node qa/.scratch/recall-diag/pair-rule.mjs` | 0 | `pair-rule.json`, `pair-rule.log` |
| `node qa/.scratch/recall-diag/inspect-one.mjs "Ward Rd & W 61st Ave" ...` | 0 | `inspect-one.log` |

The recall run's exit 1 is the ratchet, not a stray-stop regression: only one
fixture was run, so the baseline's finds on the other four fixtures came out
"no longer scored" (`recall.log`, last lines). The stray-stop row itself is
identical to `qa/recall/baseline.json:143-147`: 0 of 5 by the report, 5 of 5
when pointed there. Logs live under `qa/.scratch/` (git-ignored) and are not
committed.

## The five plants

Planted by `qa/recall/plant.mjs:242-256` (kind entry `plant.mjs:88`): one drawn
street stop is moved 60 m in a random direction, only when the new point is at
least 55 m from every line of every route the stop carries. The stop keeps its
name, id and `lines`; only its point geometry moves.

| plant | stop (stops index / id) | lines | moved to (lon, lat) | px from own line, z17 / z16 |
|---|---|---|---|---:|
| stray-stop-1 | US 40 & Lookout Mountain Rd (1223 / 22326) | EV | -105.270641, 39.710754 | 133 / 66 |
| stray-stop-2 | 10300 Block Arapahoe Rd (246 / 23015) | JUMP | -105.108252, 40.015343 | 147 / 73 |
| stray-stop-3 | 30th St & Corona Trail (5604 / 19923) | Bound | -105.254462, 40.034550 | 145 / 73 |
| stray-stop-4 | CO 93 & Mile Post 9 (1144 / 14508) | GS | -105.240372, 39.884313 | 134 / 67 |
| stray-stop-5 | S Kipling St & W Belleview Ave (2796 / 14853) | 99 | -105.110798, 39.623731 | 152 / 76 |

Each plant lists `caught_by: ["stray-stop", "stop-off-line"]`, `from: 15` and
`radius_px: 30`. `stop-off-line` has no detector anywhere in the repo (it is
only named in `finds.json`, `pins.mjs`, `plant.mjs` and the design-invariants
table); the detector that is supposed to catch these is the `stray-stop`
finding from `markFaults`.

## Which detector, and what it reported

`markFaults` (`qa/drawn/marks.mjs:24`) walks each `stops` mark in a frame,
matches the lines carrying any of the stop's routes, and flags it when the
nearest such line is over `maxStray` (50) px away (`marks.mjs:47-67`, the
threshold at line 64, the finding at line 65).

At the planted place (from `diag.json`):

| plant | z17 mark drawn | z17 finding | z16 mark drawn | z16 finding | z14 |
|---|---|---|---|---|---|
| 1 | yes | `marks/stray-stop`, 133 px | yes | `marks/stray-stop`, 66 px | marks not run |
| 2 | yes | `marks/stray-stop`, 147 px | yes | `marks/stray-stop`, 73 px | marks not run |
| 3 | yes | `marks/stray-stop`, 145 px | yes | `marks/stray-stop`, 73 px | marks not run |
| 4 | yes | `marks/stray-stop`, 134 px | yes | `marks/stray-stop`, 67 px | marks not run |
| 5 | yes | `marks/stray-stop`, 152 px | yes | `marks/stray-stop`, 76 px | marks not run |

At the 22 places the report actually looks (12 busiest stations plus 10 seeded
rail views, `qa/checks/run.mjs:60-66`):

| plant | nearest report place | distance outside that frame | places whose frame contains the plant | finding at nearest place |
|---|---|---:|---:|---|
| 1 | busiest | 26,284 px | 0 of 22 | none (stop not on screen) |
| 2 | seeded | 36,999 px | 0 of 22 | none (stop not on screen) |
| 3 | seeded | 62,245 px | 0 of 22 | none (stop not on screen) |
| 4 | busiest | 44,585 px | 0 of 22 | none (stop not on screen) |
| 5 | busiest | 23,187 px | 0 of 22 | none (stop not on screen) |

"Distance outside" is the gap from the frame's 390 x 664 px rectangle to the
plant, at z17. None of the five stops is even drawn on the nearest report
screen, so the marks check has nothing to judge there.

## The exact code path that lets each plant through

All five take the same path:

1. `qa/recall/plant.mjs:242-256` moves the stop 60 m off every line of its
   routes. `plant.mjs:88` says `stray-stop` is caught by `stray-stop` or
   `stop-off-line`.
2. `qa/recall/recall.mjs:117-120`: every plant point becomes an extra place
   with `zooms: [17, 16, 14]` and `why: 'planted'` (line 119).
3. `qa/checks/run.mjs:111-131` runs the place loop. `run.mjs:118` sets
   `detail = zoom >= DETAIL_FROM`, and `DETAIL_FROM` is 16 (`run.mjs:49`).
   `run.mjs:128` calls `markFaults(frame)` only when `detail`; `run.mjs:121`
   tags the finding with the place's reason, here `planted`.
4. `qa/drawn/marks.mjs:47-67` flags the stop (distance 133-152 px at z17,
   66-76 px at z16, over the 50 px threshold at line 64).
5. `qa/recall/recall.mjs:33` defines `PIPELINE = {'district', 'busiest',
   'seeded'}`, and `recall.mjs:127` (`const pipe = hits.filter((f) =>
   PIPELINE.has(f.where))`) drops the `planted` findings from the pipeline
   count. `recall.mjs:125-128` then records `pipeline: false, looking: true`.

The default places never come near the plants because `defaultPlaces`
(`run.mjs:60-66`) draws its 22 views from the 12 busiest stations and 10 seeded
points on **rail** geometry (`qa/lib/views.mjs:31-41`), at zooms `[17, 14]`
(`run.mjs:48`). Stops are spread over 7,527 drawn marks across the district;
22 frames cover a tiny fraction of that, and no z16 default place exists at
all.

## Why this is not a threshold, allow-list or quiet rule

- The finding is 133-152 px from the line at z17 (2.7-3.0x the 50 px
  threshold) and 66-76 px at z16 (1.3-1.5x). It is not marginal.
- The clean-build subtraction (`recall.mjs:47-52`) did not remove it: the
  final score is 5/5 targeted, so each hit survived.
- `SEVERITY['stray-stop'] = 3` (`run.mjs:28`) is not a filter; recall scores
  every kind regardless of severity.
- `LEADS` (`run.mjs:44`, platform-covered only) and `DANGLING_FROM`
  (`run.mjs:40`, dangling only) do not apply.
- `from: 15` only describes when the plant becomes a few px big; at z16 and
  z17 it is well over the threshold.

## What change would catch it, and what it costs

Counting `planted` as pipeline (`recall.mjs:33`) is not a fix: it would make
the "caught by the report" number equal the targeted number while the report
still never looks there. The real change is to give the marks rule full stop
coverage. The cheapest complete form is a district pass at one zoom: call the
stop half of `markFaults` on the whole zoom layer (`model.zoom(z)`: all marks
and all lines, world px) from the district loop in `run.mjs:80-102`, pushing
with `where: 'district'` (`run.mjs:85-88`) so `PIPELINE` counts it. This needs
the stop loop extracted from `markFaults` (or a `leads`-style option) so the
district pass does not also report `duplicate` and `translucent` everywhere.

Measured on the clean and planted builds (`district-stops.json`):

| variant | plants caught | clean stops flagged at z17 | clean stops flagged at z16 |
|---|---:|---:|---:|
| district pass, 50 px threshold | 5/5 | **145** | **68** |
| stop-centered frame per stop (same rule, one place per stop) | 5/5 | 116 | 58 |

So it catches all five, and adds no finding at the five controls themselves:
the un-moved stops are on their lines (checked explicitly: none of indices
1223, 246, 5604, 1144, 2796 is flagged on the clean build). But it does surface
145 other stops at z17 (68 at z16) that the sampled report has never judged.
These are pre-existing rule hits, not caused by the plant, and per
`docs/evaluation.md:71` they are unclassified: neither confirmed defects nor
automatic false alarms. Spot checks suggest many are real stop/line
mismatches, not drawing noise: e.g. "Ward Rd & W 61st Ave" (route 52) is
~172 m from the nearest 52 line at z15, z16 and z17 alike (`inspect-one.log`),
i.e. the ground distance is constant, not a zoom artifact. But that is a
sample, not a triage.

Threshold tuning does not separate them (same script, z17 / z16):

| `maxStray` | clean at z17 | plants at z17 | clean at z16 | plants at z16 |
|---:|---:|---:|---:|---:|
| 50 | 145 | 5/5 | 68 | 5/5 |
| 75 | 82 | 5/5 | 54 | 1/5 |
| 100 | 68 | 5/5 | 44 | 0/5 |
| 125 | 60 | 5/5 | 35 | 0/5 |
| 150 | 54 | 1/5 | 27 | 0/5 |

Other narrowings measured and rejected:

- Excluding stops within 100 m of a station, facility or terminal (the
  plant's own "street stops only" idea, `plant.mjs:243-246`): removes only 11
  of the 145.
- Matching only lines from the `routes` source (not `streets`): clean goes up
  to 1,056 at z17.
- Using the nearest street's route list to excuse a stop: 145 clean remain
  (105 of the 145 sit on a street that does carry one of their lines, even
  though the route line itself is drawn elsewhere).
- Requiring a same-named on-line twin within 150 m: catches at most 3/5 and
  still leaves 26 clean at z17.

Conclusion: the detector needs no rule change; the report needs stop
coverage. A district stop pass at z16 is the least noisy complete option
(5/5, 68 pre-existing clean hits); z17 catches the same five but with 145.
A strict "zero new findings" bar is not reachable on this fixture until those
pre-existing hits are triaged, and no threshold or exclusion tested here gets
there while keeping 5/5.

## Limits

- One fixture (`430ea4a`), seed 1, 5 per kind, dark theme. The other frozen
  fixtures were not run, which is why the recall command exits 1 against the
  full baseline.
- The 145 (z17) / 68 (z16) clean hits were counted, not classified one by one;
  the spot checks are examples, not a triage.
- The proposed district pass was measured with the existing rule geometry
  only; it was not implemented, and its runtime was not measured.
- No browser was used: all distances are from the drawn model, in screen px,
  the same units `markFaults` uses in a frame.

## Evidence files (git-ignored, not committed)

`qa/.scratch/recall-diag/`: `recall.log`, `diag.{json,log}`,
`district-stops.{json,log}`, `classify-clean.{json,log}`,
`variants.{json,log}`, `street-rule.{json,log}`, `pair-rule.{json,log}`,
`inspect-one.log`, and the scripts that produced them.
