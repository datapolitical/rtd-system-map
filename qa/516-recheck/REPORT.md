# Issue #516 recheck — downtown bus lines now drawn on their streets (evidence only, no code change)

Branch `mac/516-recheck` at `76b16ec1` (#688 and #690 on main). `gh` is
blocked in this job (`gh issue view 516` → HTTP 401 Bad credentials), so the
issue's own Done-when text could not be re-read — the same caveat as
`qa/issue516-after10/` and `qa/82-stage3-readability/`. This recheck works
from after10's stated unmet list, which named exactly one remaining
mechanism: **the sheet-3 rounding cut at tight turns (Downing/29th 37.8 m)**.
Everything else after10 listed was already shipped (#683 sweep bound) or a
documented by-design tradeoff (terminal loops #82, far-centreline divided
roads #81, station gathering).

**Verdict: met, on that basis.** #688 bounded the z14–15 bus-street rounding
in metres (`busRoundMetres`, 6 m); Downing/29th now measures 16.5 m and every
remaining >20 m point on sheet 3 falls in a documented by-design class
(accounting below, no unexplained remainder except one single-point spur
noted explicitly). No production code was changed in this job, so no street
name can have been lost by it; Champa St specifically is verified present
below in both the rebuilt lettering plan and the pixels.

## Method (same as qa/issue516-after10)

Bbox lon −105.02…−104.96, lat 39.70…39.77; every `routes.geojson` bus vertex
(4,181 pts, 42 routes) vs nearest drawn segment carrying its route
(`streets.geojson`, `sheet-3`, `sheet-3.5`, `sheet-4`); equirectangular
metres at lat 39.735, R = 6,371,000. Script: `measure.mjs` in this folder.

Control first, on the Dec-12 copied `public/data/` this worktree arrived
with (pre-#629 drawings): streets >20 m = 69 and sheet-4 = 78 — exactly
after10's numbers — and sheet-3 = 245 (the Dec-12 before number). The
detector reproduces the known faults, so its current readings can be
trusted. Drawings were then rebuilt from the on-disk real routes/streets
with current code (`node scripts/sheets.mjs`, log in `sheets-build2.log`;
no fresh RTD download, no `npm ci`), tiles recut (`tiles.log`), and the
measurement rerun.

## Results

| reference | median | mean | p90 | >20 m | notes |
|---|---|---|---|---|---|
| streets | 0.0 m | 1.1 m | 0.5 m | 69 | unchanged (terminal loops + FreeRide Civic corner only) |
| sheet-3 (z14), Dec-12 copy | 4.0 m | 7.4 m | 14.7 m | 245 | control |
| sheet-3 after #683 (after10) | 4.0 m | 7.3 m | 14.4 m | 223 | sweep bound only |
| **sheet-3 current HEAD** | **3.8 m** | **7.0 m** | **13.7 m** | **182** | #688 rounding bound; = #688's own 182 |
| sheet-3.5 (z15) current | 2.6 m | 5.7 m | 10.9 m | 171 | bound applies at z15 too |
| sheet-4 (z16) before = after | 1.5 m | 4.0 m | 8.0 m | 78 | unchanged by #688, as intended |

Named sheet-3 places, current HEAD (after10 → now):

- **Downing/29th (28/38): 37.8 m → 16.5 m** (39 pts, none >20 m). The
  rounding cut after10 left unmet is closed by #688's displacement bound.
- 0/11 at I-25 (82 window): 37.8 m → **17.5 m**; six points at the south
  bbox edge measure 20.2–22.2 m (station-gathering remainder, was 37.9 m).
- FreeRide at Union: 30.5 m → **31.0 m** (2 pts, northern apex) — the
  station-gathering/sweep remainder #688 explicitly kept; sheet-3.5 reads
  10.3 m and sheet-4 11.4 m there.
- Speer/Broadway + diagonal (3L/83D/83L): **37.0 m** — far centreline (#81),
  unchanged by design; sheet-4 reads 2.4 m (carriageways drawn at z16).

### Where the remaining 182 sheet-3 points >20 m are (exact accounting)

Classified point-by-point from `analysis-current.json`; sums check to 182
with no unexplained remainder:

| class | points | detail |
|---|---|---|
| Terminal loops (#82 simplification) | 79 | 1/10/20/23 loop 66 (124→122.9 m), route 8 loop 10 (57.5 m), FreeRide Civic Center short end 3 (27.7 m) |
| Far centreline, divided roads (#81) | 94 | Speer 3L/83D/83L(+12) 66 (≤37.0 m), FF/RX at Brighton 20 (39.7 m), route 20 west 8 (30.1 m — see far-check below) |
| Station gathering | 8 | FreeRide Union apex 2 (31.0 m), 0-group south edge 6 (≤22.2 m) |
| Route 6 single spur point | 1 | 23.6 m at (−105.00362, 39.74541): a GTFS out-and-back nub (~35 m south and back); streets carry it (0.8 m), the sheet draws the turn at the junction — the same turn-at-junction simplification as the loops, one point |

Sheet-3.5's 171 account the same way (loops 78, far 90, three 19/52 points
at Union Station 20.3–21.5 m station gathering). Sheet-4's 78 are only the
two terminal loops and FreeRide Civic (78 = 66 + 9 + 3).

Route 20 west (−105.018, 39.746), the one cluster after10 had not named,
is the #81 class, verified directly (`far-check.mjs`/`far-check.txt`): its
GTFS points sit a mean 14.8 m (max 21.6 m) from the far-only street — the
merged centreline midway between the two carriageways — and 0.0 m (max
0.6 m) from the near-only carriageways drawn from z16. It is not a rounding
or sweep displacement: the far street itself is the midway line
(`scripts/lib/streets.mjs`: "A divided road is one line out to
MERGED_UNTIL and its two carriageways from there in (#81)").

## Street names

Rebuilt lettering plan (`sheets-build2.log`): 12,760 labels, **0 overlapping
pairs, 0 unrecorded zoom changes**, 2 street names lost (recorded handovers,
as on every build; unchanged by this job — no code changed). Champa St is
present at zoom 14 in the rebuilt plan (streetNames: carried 14→15 at
[−104.996606, 39.744374]) and continues to 16 — `npm test` ok 654,
"real-data carry regression: Champa St continues from 14 to 16". It is also
visible by eye in `champa-z14-light.png` below. The held-turn variant that
lost Champa (after10) was never shipped; #688's displacement bound keeps it,
and this recheck changes nothing.

## Pictures (390×844, Chromium, real built data, light + dark)

Served by `npm run dev` on the assigned port 8792 (stopped by exact PID
after captures; Live relay not needed for these static captures), tiles
recut from the rebuilt sheets first. 12 captures, cameras exact at z14,
0 page errors (`capture.mjs`, `manifest.json`, `capture.log`). Read by eye:
downing-z14-dark, champa-z14-light, union-z14-dark, speer-z14-dark,
west20-z14-light, civic-z14-dark.

- `downing-z14-dark/light.png` — route 38's diagonal meets Downing St at
  31st with only the small residual hook (16.5 m ≈ 2 px); street names
  (Downing St, California St, MLK Blvd) clear, nothing covered.
- `champa-z14-light/dark.png` — "Champa St" present at z14 in pixels;
  route lists and X/Y/Z stop groups legible in both themes.
- `union-z14-dark/light.png` — Union Station hall and rail pack clean;
  FreeRide's pink line reaches its northern apex loop.
- `speer-z14-dark/light.png` — Speer diagonal on its far centreline with
  the lens pieces at Broadway/Lincoln crossings (pre-existing #81).
- `west20-z14-light/dark.png` — route 20's single far line along the
  divided pair west of the stadiums, names clear.
- `civic-z14-dark/light.png` — packs clean; FreeRide's short end at Civic
  Center as documented.

## Tests

Full `npm test` run once at the end (`npm-test.log`): **1808 tests,
1803 pass, 2 fail, 3 skipped**. Both failures are file-level
`pmtiles-pack` / `pmtiles-warm` (`public/vendor/pmtiles.mjs` missing in
this worktree copy — the known runner-noise family recorded in #688/#82;
neither touches the sheets drawing). The lettering-plan real-data tests
pass, including the Champa St carry pin (ok 654).

## Unmet / caveats (stated, not hidden)

1. Done-when re-read on landing (gh working again): #516 requires that at
   z12-z16, light and dark, phone width, *every* downtown bus line is drawn
   on the streets RTD's shapes put it on, confirmed against GTFS at real
   places, with before/after pictures. The rounding cut (after10's sole
   unmet mechanism) is closed — Downing 16.5 m, I-25 17.5 m, 245->182 — but
   the literal "every line on its street" is not met: 182 points >20 m
   remain, all in documented by-design classes (terminal loops 79 -> #82,
   far-centreline divided roads 94 -> #81, station gathering 8, one
   route-6 spur point). So this lands as Refs #516, not Fixes: #516 stays
   open until #81/#82 classes are drawn on-street or Chris accepts those
   classes as meeting the done-when.
2. Residuals that remain by those documented decisions: Downing hook
   16.5 m (visible, small), FreeRide Union apex 31.0 m at z14 only,
   far-centreline offsets ≤39.7 m at z14–15 (carriageways from z16),
   terminal loops undrawn as loops. None is a new displacement introduced
   by current code; sheet-4 and streets readings are unchanged.
3. Data measured is the on-disk Dec-12 RTD build (`meta.json` built
   2026-12-12; counts routes 118, stops 7,527), redrawn by HEAD code —
   the same basis as after10/#688, not a fresh RTD download.
