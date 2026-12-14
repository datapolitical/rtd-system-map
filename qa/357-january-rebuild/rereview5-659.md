# Independent confirmatory re-review of PR #659 at HEAD 1963bffc (residuals R1–R4)

Scope: `git diff e2475ef9...HEAD` (HEAD `1963bffc` "Fix the confirmatory
residuals"), code in `scripts/lib/gtfs.mjs`, `representativeDates`
(:118–222). Prior findings: `qa/357-january-rebuild/confirmatory-659.md`
at 81019d13 (residuals R1–R4). Method: read the prior report and the
81019d13..1963bffc diff (cohort periodEnd :141–149, empty-pattern guard
:180–187, uncapped backward search :200, smaller-set tie-break :217),
then ran the actual HEAD `representativeDates` on synthetic calendars:
the prior probe verbatim (`confirmatory-659-probe.mjs`, output in
`rereview5-659-original-probe-output.txt`), plus variant matrices in
`rereview5-659-probe.mjs` / `rereview5-659-probe2.mjs` (outputs
`rereview5-659-probe-output.txt`, `rereview5-659-probe2-output.txt`;
the "exploratory" section of probe 1 is unasserted, its lines are
quoted as evidence). Existing tests pass (`node --test
test/tiers.test.mjs test/refresh.test.mjs`, 23/23). No source files
were edited and `build:data` was not run; no dev servers were needed
or started for this unit-level review.

The fix at HEAD: periodEnd is the modal end of the largest start-date
cohort among in-effect services (tie: latest start, then later end)
instead of the latest-start group's modal end; the forward loop no
longer notes an empty pattern (`gtfs.mjs:180–187`); the backward
search runs to `feedStart` instead of 56 days (:200); a pattern tie
goes to the smaller service set (:217).

## Verdict per residual

| Residual | Verdict |
|---|---|
| R1 — anchor-day empty pattern for missing kind | **Fixed.** Every build weekday for a missing Sunday/Saturday/weekday returns the nearest earlier in-period day, never `[]`. |
| R2 — kind ended >56 days before build aborts | **Fixed.** Long-ended Sunday/Saturday/weekday kinds are found, including at `feedStart`. |
| R3 — sole late-starting short extra truncates | **Fixed on its calendar and all single-extra start-date variants with an intact cohort; not fixed in full.** A sole late extra that ties the diminished in-effect cohort still shrinks the bound (R3T below). |
| R4 — sole late-starting spanning Sunday extends bound | **Fixed on its calendar and before/with/after-cohort variants with an intact cohort; not fixed in full.** Cohort modal-end tie (E3) and diminished-cohort tie (E1) still draw the next period's Sunday early. |

## R1 — fixed

Missing Sunday (`NOW_SU` ends 2026-12-20, rest to 2027-01-02): builds
Sun 12-20, Mon 12-21, Tue 12-22, Wed 12-23, Thu 12-24, Fri 12-25,
Sat 12-26, Sun 12-27, Mon 12-28, Thu 12-31 and Sat 2027-01-02 all give
`sunday=2026-12-20[NOW_SU]` — including build Sun 2026-12-27, which at
81019d13 gave `sunday=2026-12-27[]`.

Missing Saturday (`NOW_SA` ends 2026-12-19): builds Sat 12-19, Sun
12-20, Mon 12-21 … Sat 12-26, Sun 12-27 and 2027-01-02 all give
`saturday=2026-12-19[NOW_SA]`.

Missing weekday (`NOW_WK` ends Fri 2026-12-18): builds Fri 12-18,
Sat 12-19, Sun 12-20, Mon 12-21 … Fri 12-25, Sat 12-26, Sun 12-27,
Mon 12-28 and 2027-01-02 all give `weekday=2026-12-18[NOW_WK]` — a
missing weekday kind is now supplied on Mon–Fri builds too, where at
81019d13 it returned `weekday=<build day>[]`.

Control (exception row on the anchor Sunday, build 2026-12-27) still
gives `sunday=2026-12-20[NOW_SU]`. No empty service set was returned
for any missing kind on any build weekday.

## R2 — fixed

Sunday ended 2026-10-18 (57+ days before the builds): builds
2026-12-14, Sun 12-27 and 2027-01-02 all give
`sunday=2026-10-18[NOW_SU]` instead of throwing `No typical sunday
found`. Further back: Sunday ended 2026-10-04, build Sun 12-27 →
`2026-10-04[NOW_SU]`; Sunday ended on `feedStart` itself (2026-09-27),
build 2027-01-02 → `2026-09-27[NOW_SU]`. Saturday analogue (ended
2026-10-17, build Sat 12-26) → `2026-10-17[NOW_SA]`; weekday analogue
(ended 2026-10-16, builds Mon 12-21 and Fri 12-25) →
`2026-10-16[NOW_WK]`. No aborts.

Unchanged degenerates (note only, as in the prior report): a Sunday
kind with no service anywhere before the build still throws (no
earlier Sunday exists in the feed), and a kind absent from the whole
current period still takes the nearest earlier day from the previous
period (probe `F1-noSU-in-period+OLD`: build 2026-12-08 →
`sunday=2026-11-22[OLD_SU]`; Sundays now also give that instead of
`[]`).

## R3 — exact calendar and start-date variants fixed; cohort-tie residual remains

Exact calendar (`EXTRA_WK` Mon–Fri 2026-12-20..27, sole latest
starter; WK/SA/SU 2026-12-13..2027-01-02): build 2026-12-14 →
`weekday=2026-12-14[WK]`; builds 12-21 and 12-22 →
`weekday=2026-12-28[WK]` (was `2026-12-21/22[EXTRA_WK,WK]`). The
period bound is no longer shrunk to Dec 27, and the 5–5 weekday tie
goes to the smaller set.

Extra starting at various dates (`EXTRA_WK` ending 2026-12-27,
starts 2026-12-06, 12-13, 12-14, 12-20, 12-21, 12-23, 12-27; builds
12-14, 12-21, 12-22, 12-28): builds 12-21, 12-22 and 12-28 all give
in-period `[WK]` weekdays (2026-12-28 for starts ≤12-21). Builds on
12-14 with the extra already in effect (starts 12-06/13/14) give
`weekday=2026-12-14[EXTRA_WK,WK]`: the extra then covers 10 of the
15 remaining weekdays to Jan 2, so it is the in-period majority
pattern with the bound intact (the Jan 2 WK-only weekdays are
sampled, as the 12-21 builds show) — not a bound truncation and not
a wrong-period pick. Sole-late Sunday/Saturday extras (Dec 20–27)
also stay in period (Sunday builds → `2026-12-27[EXTRA_SU,SU]`, the
only in-period Sunday; Saturday build 12-21 → `2027-01-02[SA]` on the
smaller-set tie).

Remaining defect (R3T, probe 2): a sole late extra still truncates
when it ties a diminished in-effect cohort. Calendar: `WK_CARRY`
Mon–Fri Sep 27..Jan 2, `SA` Dec 13..Dec 19, `SU` Dec 13..Jan 2,
`EXTRA_WK` Dec 20..27 (sole latest starter), NEXT from Jan 3.

- Build **2026-12-21 → weekday=2026-12-21[EXTRA_WK,WK_CARRY]**
  (also 12-20 → 12-21, 12-22 → 12-22), although WK_CARRY-only
  weekdays continue to Jan 2. Control with `WK` starting Dec 13
  instead of the Sep carry-over: builds 12-21/12-22 →
  `weekday=2026-12-28[WK]`.
- Mechanism: at the build, in-effect groups are Sep 27 {WK_CARRY},
  Dec 13 {SU} (SA ended Dec 19) and Dec 20 {EXTRA_WK} — all size 1,
  so the latest-start tie picks the extra's group alone and
  `periodEnd` shrinks to Dec 27 (`gtfs.mjs:145–148`), excluding the
  Dec 28–Jan 1 WK-only weekdays. This is the R3 symptom reached
  through the cohort tie instead of the old latest-start rule.

## R4 — exact calendar and before/with/after variants fixed; cohort-tie residuals remain

Exact calendar (`SU_LONG` Sun Dec 20..Mar 27 sole latest starter;
WK/SA/SU Dec 13..Jan 2): build 2026-12-14 →
`sunday=2026-12-20[SU,SU_LONG]`; builds 12-21 and 12-28 →
`sunday=2026-12-27[SU,SU_LONG]` (was `2027-01-03[NEXT_SU,SU_LONG]`).

Spanning Sunday starting before/with/after the cohort (cohort
WK/SA/SU Dec 13..Jan 2), starts Sep 27, Dec 06, Dec 13, Dec 20,
Dec 27, Dec 28 (end Mar 27), builds Dec 14, 12-21, 12-28, 12-30:
**every** build gives a Sunday ≤2027-01-02 with no `NEXT_SU`
(`[SU,SU_LONG]` from the first Sunday on/after its start; `[SU]`
before it). Sole-late spanning Saturday and weekday (Dec 20..Mar 27)
likewise stay in period (Saturday ≤Jan 2 `[SA,SA_LONG]`; weekday
pattern `[WK,WK_LONG]` on in-period weekdays, never `NEXT_WK`).
Before-cohort carry-over with a Dec 20 cohort (`SU_CARRY` Sep..Mar +
WK/SA/SU_NEW Dec 20..Jan 2) builds 12-21/12-28/12-30 →
`sunday=2026-12-27[SU_CARRY,SU_NEW]`; spanning Sunday **with** a
Dec 20 cohort (`WK_NEW`/`SA_NEW` to Jan 2 + `SU_LONG`) builds
12-21/12-28/12-30 → `sunday=2026-12-27[SU_LONG]` (the prior
`COHORT-SPAN` case still works).

Remaining defects — next period drawn early when the cohort choice
ties or diminishes:

- **E3 (spanning with cohort, modal-end tie).** `WK` Dec 13..Jan 2 +
  `SU_LONG` Dec 13..Mar 27 (the Dec 13 cohort), `SA_CARRY`
  Sep 27..Jan 2 (Saturday unchanged at the Dec 13 change), NEXT from
  Jan 3. **Every build Dec 13–30 → `sunday=2027-01-03[NEXT_SU,SU_LONG]`**,
  although the in-period Sunday Dec 27 `[SU_LONG]` exists and WK/SA
  end Jan 2. Control with SA also starting Dec 13 (`SA_NEW`): builds
  12-14/12-21/12-28 → `sunday=2026-12-20/27[SU_LONG]`. Mechanism: the
  largest cohort is Dec 13 {WK (Jan 2), SU_LONG (Mar 27)}; its ends
  tie 1–1 and the tie goes to the later end (Mar 27), so the Sunday
  bound extends into the next period and the repeating
  `[NEXT_SU,SU_LONG]` pattern outnumbers the single in-period Sunday
  (`gtfs.mjs:146–148`). (Across all in-effect services the modal end
  is Jan 2, 2–1; restricting to the cohort creates the tie.)
- **E1 (spanning after cohort, diminished cohort).** `WK`
  Dec 13..Dec 18 and `SA` Dec 13..Dec 19 (both missing kinds, R1
  shapes), `SU` Dec 13..Jan 2, sole-late `SU_LONG` Dec 20..Mar 27,
  NEXT from Jan 3. Builds **12-20, 12-21, 12-27, 12-28 →
  `sunday=2027-01-03[NEXT_SU,SU_LONG]`** (builds 12-14 and 12-19,
  before/at the cohort change, are in period). Control with WK/SA
  running to Jan 2 (the intact R4 calendar): builds 12-21/12-28 →
  `sunday=2026-12-27[SU,SU_LONG]`; the missing WK/SA picks themselves
  are correct (`2026-12-18[WK]`, `2026-12-19[SA]`). Mechanism: once
  WK/SA have ended, the in-effect cohort is Dec 13 {SU} size 1,
  tying `SU_LONG`'s Dec 20 group size 1; the latest-start tie picks
  `SU_LONG` alone, so `periodEnd` becomes Mar 27 (`gtfs.mjs:145`).
  Same mechanism, spanning **before** cohort: probe 2
  `BEFORE-diminished-old-group2` build 2026-12-21 →
  `weekday=2027-01-04[NEXT_WK,WK_OLD]`, `sunday=2027-01-03[NEXT_SU,SU_CARRY]`
  (Sep cohort of 2 beats the diminished Dec 13 cohort of 1). Two
  late spanning services (probe 1 `E2`) and a larger old cohort
  (`E6`) draw the next period early the same way.

## F3 / F4 — pre-existing, unchanged (note only)

Verified at HEAD with the prior probe, outputs identical to the prior
report: F3 (`NEXT_SU` overlapping from Dec 20) build 2026-12-08 →
`sunday=2026-12-20[NEXT_SU,NOW_SU]`; F4 gap (next from Jan 10) build
2027-01-05 → NEXT picks Jan 10/11/16; F4 before `feedStart` build
2026-12-08 → NEXT from Jan 3/4/9; F4 after `feedEnd` build 2027-01-10
→ throws `No typical weekday found`. Standard disjoint periods and
the F2/within-kind exact calendars are also unchanged (prior probe
verbatim at HEAD: STD builds to Jan 2 pick NOW, Jan 3–4 pick NEXT;
F2 builds pick the current-period Sunday; `WK-trunc`/`SA-wrongpick`/
`SU-abort` all pick the base pattern). Nothing in F3/F4 is worsened
by the cohort change; the E1/E3 defects above are the R3/R4 classes
reached through cohort ties, not F3's early-start overlap.

## Verdict

R1 and R2 are fixed on every variant tested (each build weekday for
each missing kind; long-ended kinds to `feedStart`). R3 and R4 are
fixed on their exact calendars and on the intact-cohort variants
(extra at every start date Dec 06–27; spanning Sunday starting
Sep 27/Dec 06/Dec 13/Dec 20/Dec 27/Dec 28, plus spanning
Saturday/weekday and the Dec 20 cohort cases), but **not fixed in
full**: when the in-effect cohort ties (modal-end tie E3, sole-late
tie against a diminished cohort E1/R3T), `periodEnd` is still taken
from the spanning/extra service alone, truncating the kind (R3T) or
drawing the next period's service early (E1, E3). Those are real
remaining `representativeDates` defects in the R3/R4 classes (next
period early; wrong-period pick); no empty/abort defects remain
outside the degenerate no-earlier-service case. F3/F4 unchanged.
