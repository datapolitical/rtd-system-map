# Independent confirmatory review of PR #659 at HEAD def9ddef (residuals R3T, E3, E1)

Scope: `qa/357-january-rebuild/rereview5-659.md`, `rereview5-659-probe2.mjs`,
and `git diff origin/main...HEAD` (HEAD `def9ddef`). The only code change
from 1963bffc is the period-end rule in `scripts/lib/gtfs.mjs:141–151`:
`periodEnd` is now the modal end date over **all** in-effect services
(tie: earliest), and each kind's forward bound is
`min(latest in-effect end for that kind, periodEnd)`.

Method: ran the actual HEAD `representativeDates` on synthetic calendars —
`rereview5-659-probe2.mjs` verbatim (output
`rereview6-659-probe2-output.txt`), `rereview5-659-probe.mjs` verbatim
(`rereview6-659-probe1-output.txt`, asserted failures 0; its
E1/E2/E5/E6 lines are unasserted exploratory), plus a new asserted probe
`rereview6-659-probe.mjs` (output `rereview6-659-probe-output.txt`:
55 ok, failures EXACT 2, TIER2 9 lines) covering the exact E1/E3/R3T
calendars, standard disjoint periods, tier-1 staggered variants (Jan 02
strict majority, or Jan 02–Mar 27 tie), and tier-2 diminished-tie /
majority-spanning variants. Existing tests pass
(`node --test test/tiers.test.mjs test/refresh.test.mjs`, 25/25), but
they do not cover E1 build 2026-12-14. No source files were edited and
`build:data` was not run.

## Verdict per named residual

| Residual | Verdict |
|---|---|
| E3 — spanning Sunday tied modal end in cohort draws next Sunday early | **Fixed.** Every build Dec 13–30 (probe2 verbatim) gives an in-period Sunday; tier-1 missing-Saturday and spanning-start variants also pass. |
| R3T — sole late extra tied with diminished cohort shrinks bound | **Fixed on its exact calendar and single-missing-kind variants; not fixed in full.** With both other kinds missing at the build, a 1–1 tie picks the extra's Dec 27 end and truncates again (D2). |
| E1 — spanning after cohort with missing kinds draws next Sunday early | **Fixed on the flagged builds (Dec 20–28); not fixed in full — a regression on the same calendar.** Build Dec 14 now throws `No typical saturday found`, and Dec 19 stale-picks Sun Dec 13 `[SU]` (D1). |
| Standard disjoint periods | **Pass.** Dec builds pick NOW services ≤Jan 02, Jan 03–04 pick NEXT; unchanged. |

Remaining real defects (next-period-early / abort / wrong service set
from a truncated bound): **D1** E1 Dec 14 abort (exact calendar) and the
same tie truncating to a stale backward pick (Dec 19; long-history
variant); **D2** early-ending extra winning the tie-earliest rule when
Jan 02 services are not a strict majority (R3T both-kinds-missing, and
the two-extras 2–2 tie); **D3** majority-spanning ends (BEFORE/E2/E6)
still draw the next period early. D2/D3 need the Jan 02 services to
fail to be a strict majority of the in-effect set at the build day;
each is stated with that precondition below. F3/F4 unchanged (note only).

## E3 — fixed

Exact calendar (probe2 verbatim, all builds): `SA_CARRY` Sep 27..Jan 02,
`WK` Dec 13..Jan 02, `SU_LONG` Dec 13..Mar 27, NEXT from Jan 03.

- Builds 12-13, 12-14, 12-20, 12-21, 12-27, 12-28, 12-30 →
  `sunday=2026-12-13/20/20/27/27/27/27[SU_LONG]` — never `NEXT_SU`.
  (Was `2027-01-03[NEXT_SU,SU_LONG]` on every build at 1963bffc.)
  Mechanism fixed: over all in-effect services Jan 02 wins 2–1
  (WK + SA_CARRY), so `periodEnd=Jan 02`.
- Control (SA also Dec 13): builds 12-14/12-21/12-28 →
  `sunday=2026-12-20/27[SU_LONG]`.
- Tier-1 variant (SA_CARRY ends Dec 19, i.e. Saturday missing at the
  Dec 21/28 builds): in-effect WK Jan 02 vs SU_LONG Mar 27 ties 1–1,
  tie-earliest gives Jan 02; builds 12-14/12-21/12-28 →
  `sunday=2026-12-13/27/27[SU_LONG]`, `saturday=2026-12-19[SA_CARRY]`.

## R3T — fixed on its calendar; not fixed when both other kinds are missing (D2)

Exact calendar (`WK_CARRY` Sep 27..Jan 02, `SA` Dec 13..Dec 19, `SU`
Dec 13..Jan 02, `EXTRA_WK` Dec 20..27 sole late starter, NEXT Jan 03):

- Builds **12-20, 12-21, 12-22 → `weekday=2026-12-28[WK_CARRY]`**
  (was `2026-12-21/22[EXTRA_WK,WK_CARRY]` at 1963bffc); build 12-14 →
  `2026-12-14[WK_CARRY]`. At Dec 21 the in-effect ends are Jan 02 ×2
  (WK_CARRY, SU) vs Dec 27 ×1 (EXTRA_WK): modal Jan 02, bound intact,
  and the 5–5 weekday tie goes to the smaller set.
- Tier-1 variants pass: only SU missing (`WK_CARRY`+`SA` Jan 02 modal
  2–1, build 12-21 → `2026-12-28[WK_CARRY]`); extra starting Dec 14 or
  Dec 23 with SA missing (builds 12-21/12-22 → weekday `[WK_CARRY]`
  only, Dec 28 / Dec 21–22 by start date).

D2 (tier-2, both other kinds missing): same shape but `SU` also ends
Dec 20 (`SA` ends Dec 19). At build Dec 21–22 the only in-effect
services are `WK_CARRY` (Jan 02) and `EXTRA_WK` (Dec 27) — a 1–1 tie,
and tie-earliest picks **Dec 27**, truncating the bound
(`gtfs.mjs:145`, `:150`, `:173`):

- Build **2026-12-21 → `weekday=2026-12-21[EXTRA_WK,WK_CARRY]`**,
  build 12-22 → `2026-12-22[EXTRA_WK,WK_CARRY]`, although the
  WK_CARRY-only weekdays Dec 28..Jan 01 (5 days, tie-winner under the
  smaller-set rule) exist. Identical symptom to the original R3T.
- Same mode, two extras (probe1 E5 shape, `WK`+`SA` Jan 02 vs
  `EXTRA_WK`+`EXTRA_SA` Dec 27, tie 2–2 → earliest Dec 27): build
  12-21 → `weekday=2026-12-21[EXTRA_WK,WK]`,
  `saturday=2026-12-26[EXTRA_SA,SA]` instead of the in-period
  smaller sets `2026-12-28[WK]` / `2027-01-02[SA]`.

Precondition: the Jan 02 services must not be a strict majority of the
in-effect set (here 1 of 2, resp. 2 of 4, both other kinds ended before
the build). One missing kind (the exact R3T shape) is fine.

## E1 — flagged builds fixed; Dec 14 abort and Dec 19 stale pick remain (D1)

Exact calendar (`WK` Dec 13..Dec 18, `SA` Dec 13..Dec 19, `SU`
Dec 13..Jan 02, sole-late `SU_LONG` Dec 20..Mar 27, NEXT Jan 03).
Rereview5 flagged builds 12-20, 12-21, 12-27, 12-28; builds 12-14 and
12-19 were in period at 1963bffc.

- **Flagged builds fixed:** 12-20 → `sunday=2026-12-20[SU,SU_LONG]`,
  12-21/12-27/12-28 → `sunday=2026-12-27[SU,SU_LONG]`; weekday
  `2026-12-18[WK]`, saturday `2026-12-19[SA]` (missing kinds correct).
  At Dec 20+ only SU (Jan 02) and SU_LONG (Mar 27) are in effect:
  1–1 tie → earliest Jan 02.
- **D1a — abort on an exact-calendar build (regression):** build
  **2026-12-14 → THROWS `No typical saturday found in the GTFS
  calendar`** (1963bffc: `sunday=2026-12-20[SU,SU_LONG]`,
  `saturday=2026-12-19[SA]`). Mechanism: at Dec 14 the in-effect ends
  are WK Dec 18, SA Dec 19, SU Jan 02 — all count 1, tie-earliest
  picks **Dec 18** as `periodEnd`; the Saturday/Sunday bounds become
  Dec 18 (`:150`), so the forward search skips Sat Dec 19 and Sun
  Dec 20 (`:173`). The backward search finds Sun Dec 13 `[SU]`, but
  no Saturday exists before `feedStart` (2026-12-13, a Sunday; SA
  starts Dec 13), so Saturday stays empty and `:215` throws.
- **D1b — stale Sunday on the next build:** build **2026-12-19 →
  `sunday=2026-12-13[SU]`** (1963bffc: `2026-12-20[SU,SU_LONG]`).
  In-effect SA Dec 19 vs SU Jan 02 tie → `periodEnd=Dec 19`; Sun
  Dec 20 is excluded and the backward search takes Dec 13 `[SU]`,
  omitting SU_LONG. Weekday/Saturday picks (Dec 18 `[WK]`,
  Dec 19 `[SA]`) are correct.
- **Long-history control (tier-2 C):** same ends, all services from
  Sep 27. Build 12-14 → `saturday=2026-12-12[SA]` (stale date, same
  service — minor), `sunday=2026-12-13[SU]` (omits SU_LONG);
  build 12-19 → `sunday=2026-12-13[SU]`. So with earlier history the
  abort softens to a stale backward pick, but the Sunday service set
  is still wrong: the truncation, not the stub's Dec 13 start, is the
  defect. (The abort itself needs no earlier Saturday in the feed, as
  in the exact stub calendar.)
- Tier-1 one-missing-kind variants pass at Dec 14: only WK missing
  (SA+SU Jan 02 modal 2–1 → `sunday=2026-12-20[SU,SU_LONG]`) and only
  SA missing at Dec 21 (`sunday=2026-12-27[SU,SU_LONG]`). The abort
  needs both WK and SA ending early with distinct ends (Dec 18/Dec 19)
  while SU runs to Jan 02 — the exact E1 shape.

## Majority-spanning variants — still draw the next period early (D3)

Precondition: Mar 27 ends are a strict majority of the in-effect ends,
so modal-over-all picks Mar 27 (`:144–145`) and the bound extends into
the NEXT period; the repeating `[NEXT_*, …]` pattern then outnumbers
the in-period one. All of these draw NEXT early at HEAD:

- **BEFORE-diminished-old-group2** (probe2 verbatim; `WK_OLD` +
  `SU_CARRY` Sep 27..Mar 27 = 2, `SU_NEW` Jan 02 = 1, SA ended
  Dec 19): builds 12-14 **and** 12-21 →
  `weekday=2027-01-04[NEXT_WK,WK_OLD]`,
  `sunday=2027-01-03[NEXT_SU,SU_CARRY]`. (At 1963bffc Dec 14 was in
  period; only Dec 21 failed. The Dec 14 case is now worse.)
- **E2 two late spanning services** (probe1 exploratory; build 12-21,
  WK Jan 02 vs SA_LONG+SU_LONG Mar 27):
  `saturday=2027-01-09[NEXT_SA,SA_LONG]`,
  `sunday=2027-01-03[NEXT_SU,SU_LONG]`, although SA_LONG/SU_LONG alone
  run on the in-period Sat Dec 26 / Sun Dec 27.
- **E6 old larger cohort** (probe1 exploratory; 4× Mar 27 vs 3× Jan 02):
  build 12-21 → all three kinds draw NEXT
  (`2027-01-04[NEXT_WK,WK_OLD]`, `2027-01-09[NEXT_SA,SA_OLD]`,
  `2027-01-03[NEXT_SU,SU_OLD,SU_OLD2]`). E6's duplicate Sunday service
  is the most contrived of the three; BEFORE and E2 need only two
  services spanning the Jan 03 boundary against one Jan 02 service
  left in effect (the other kinds' Dec 13 services having ended).

For scale: a single spanning service against an intact cohort, or
tied 1–1 with the Jan 02 services, is fine — the tier-1 spanning-start
matrix (SU_LONG starts Sep 27, Dec 06, Dec 13, Dec 20, Dec 27, Dec 28
against WK/SA/SU Dec 13..Jan 02; builds Dec 14/21/28, 18/18 ok, all
Sundays ≤Jan 02, no NEXT_SU) and the sole-late spanning
Saturday/weekday variants pass.

## Standard disjoint periods — pass

Real-feed shape (FR/MT/SA/SU/WK Sep 27..Jan 02; `*_3883` Jan 03..Mar 27):
builds 2026-12-14, 12-28, 12-30, 2027-01-02 pick NOW services with
dates ≤2027-01-02 (e.g. Dec 28 → `weekday=2026-12-28[MT,WK]`,
`saturday=2027-01-02[SA]`, `sunday=2026-12-27[SU]`); builds
2027-01-03/01-04 pick `*_3883` from Jan 03. No NEXT service is drawn
early and no abort.

## F3 / F4 — pre-existing, unchanged (note only)

Probe note-only lines at HEAD match rereview5: F3 (NEXT_SU overlapping
from Dec 20) build 2026-12-08 → `sunday=2026-12-20[NEXT_SU,NOW_SU]`;
F4 gap (NEXT from Jan 10) build 2027-01-05 → NEXT picks
Jan 10/11/16. Probe1 verbatim at HEAD: asserted failures 0 (its R1/R2/
R3/R4 asserted matrices still pass); the D1/D2/D3 cases above are in
its unasserted exploratory lines or uncovered build dates (E1 Dec 14
is not in probe1 at all; probe2's E1 Dec 14 line is the throw above).
Nothing in F3/F4 is worsened; D1 is a new regression from
tie-earliest-over-all (Dec 14 in period at 1963bffc), and D3's
BEFORE Dec 14 case likewise regressed.

## Verdict

E3 is fixed, and R3T/E1 are fixed on the builds rereview5 flagged —
but not in full. Three real remaining `representativeDates` defects,
all from `periodEnd` being a single modal end over the diminished
in-effect set (`gtfs.mjs:141–151`): **D1** tie-earliest picks an
early-ending kind's end (WK Dec 18) on the exact E1 calendar at build
Dec 14, aborting (`No typical saturday found`) and stale-picking the
Sunday at the Dec 19 build (Dec 14 too, with long history); **D2**
tie-earliest picks a sole extra's
Dec 27 end when Jan 02 services are not a strict majority, truncating
the weekday bound back to the R3T symptom; **D3** strict-majority
Mar 27 ends extend the bound into the next period (BEFORE/E2, and
the contrived E6). Standard disjoint periods, the exact E3 calendar,
the exact R3T calendar, and tier-1 staggered variants (intact cohort,
one missing kind, sole spanning service tied with Jan 02) all pass.
F3/F4 unchanged.
