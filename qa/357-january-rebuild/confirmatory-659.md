# Independent confirmatory review of PR #659 at HEAD 81019d13

Scope: `git diff e2475ef9...HEAD` (identical to `git diff origin/main...HEAD`;
PR commits 0106c341..81019d13), code in `scripts/lib/gtfs.mjs`
(`representativeDates`, lines 118–218 at HEAD). Prior findings are from
`qa/357-january-rebuild/re-review-659.md`. Method: read the prior report, the
diff and the consumers (`scripts/build-data.mjs:181`,
`refresh/check.mjs:87–94`), then ran the actual HEAD `representativeDates` on
synthetic calendars. Every quoted output below is produced verbatim by
`qa/357-january-rebuild/confirmatory-659-probe.mjs` against HEAD; full output
is in `qa/357-january-rebuild/confirmatory-659-probe-output.txt`. Existing
tests pass (`node --test test/tiers.test.mjs test/refresh.test.mjs`, 21/21) —
the residual cases below are not covered by them. No source files were
edited; `build:data` was not run.

The bound at HEAD, for reference: per-kind end is the earlier of the kind's
latest in-effect end and the period end (`scripts/lib/gtfs.mjs:148–152`);
the period end is the modal end among the in-effect services with the latest
start date, tie going to the later end (`:140–147`); a kind with no service
in effect gets end = anchor, intended as no forward days, with the nearest
earlier day with service supplied by the backward search (`:151`, `:195–209`).

## Verdict per prior finding

| Finding | Verdict |
|---|---|
| F1 — kind with no in-effect service draws next period early | **Not fixed.** The exact prior calendar is fixed on the prior build day, but building on the missing kind's own weekday returns an empty service set, and a kind ended more than 56 days before the build aborts. |
| F2 — backward majority crossing into the previous period | **Fixed** on its calendar and variants: nearest-earlier pick stays in the current period. (The stated nearest-earlier fallback itself returns the previous period when the current period has no such day at all — noted under F2, not a majority crossing.) |
| Within-kind truncation/abort from a same-kind extra ending early | **Not fixed in full.** All three exact prior calendars are fixed, but a same-kind extra that is the sole latest-starting in-effect service still truncates its kind (short extra) or extends the bound into the next period (long spanning Sunday). |
| F3 / F4 (pre-existing) | Unchanged, not worsened. Note only. |

## Standard disjoint periods (sanity)

NOW_* 2026-09-27..2027-01-02, NEXT_* 2027-01-03..2027-03-27 (probe `STD`):
builds 2026-12-08, 12-14, 12-27, 12-28, 12-30, 2027-01-01 and 01-02 all pick
only NOW services with dates ≤ 2027-01-02 (Sunday 2026-12-27 on the last
four); builds 2027-01-03 and 01-04 pick NEXT for every kind. As before.

## F1 — not fixed

Exact prior calendar (probe `F1`): NOW_WK/NOW_SA 2026-09-27..2027-01-02,
NOW_SU 2026-09-27..**2026-12-20**, NEXT_* 2027-01-03..2027-03-27.

- Build 2026-12-14 → Sunday 2026-12-20 [NOW_SU] (as before).
- Build **2026-12-28 → Sunday 2026-12-20 [NOW_SU]** — fixed: previously
  2027-01-03 [NEXT_SU]. Builds 12-21, 12-30 and 2027-01-02 also give
  2026-12-20 [NOW_SU]; build 2027-01-03 gives NEXT.

Residual defects on the same calendar (and its Saturday/weekday analogues):

### R1. Building on the missing kind's own weekday returns `[]` for that kind

- `F1` build **2026-12-27 (Sunday) → sunday=2026-12-27[]**, instead of
  2026-12-20 [NOW_SU] given by the 12-28 build.
- Saturday analogue (`F1-SAT-ended(Dec19)`: NOW_SA ends 2026-12-19, other
  kinds to 2027-01-02): build Sat 2026-12-26 → saturday=2026-12-26[];
  build Sun 2026-12-27 (same calendar) → saturday=2026-12-19 [NOW_SA].
- Weekday analogue (`F1-WK-ended(Dec18)`: NOW_WK ends 2026-12-18):
  builds Mon 2026-12-21, Tue 12-22 and Mon 12-28 → weekday=<build day>[];
  builds Sat 12-26 and Sun 12-27 → weekday=2026-12-18 [NOW_WK]. So a missing
  weekday kind is never supplied on a Mon–Fri build.
- Control: same `F1` calendar with an exception row on 2026-12-27, build
  2026-12-27 → sunday=2026-12-20 [NOW_SU]. The exception skips the anchor
  day, so the backward search runs.

Mechanism: the missing-kind bound is `anchor` (`gtfs.mjs:151`) and the
forward loop skips only `date > bounds[kind].end` (`:174`), so the anchor
day itself is included. On that day `servicesOn` is empty, and the empty
pattern is noted (`:185`); `missing` is then false because it tests
`!patterns[k].size` (`:195`), so the backward search never runs for that
kind. This contradicts the stated bound (no forward days for a missing
kind, `:137–138`). Impact: `scripts/build-data.mjs:181` receives an empty
service set for that kind, so no trips are counted for it
(`routeFrequency`, `gtfs.mjs:305–306`) — a blank Sunday/Saturday/weekday
instead of the nearest earlier period day. With the prior Monday build
this was masked; the added tests only build on a non-kind day (2026-12-28,
Monday, for a missing Sunday).

### R2. A kind ended >56 days before the build aborts the build

Calendar (`LONG-ENDED-SU`): NOW_WK/NOW_SA 2026-09-27..2027-01-02,
NOW_SU 2026-09-27..**2026-10-18**, NEXT_* 2027-01-03..2027-03-27.

- Build 2026-11-02 → sunday=2026-10-18 [NOW_SU].
- Build **2026-12-14 and 2026-12-28 → throws `No typical sunday found in
  the GTFS calendar`**, although NOW_SU ran inside the same
  Sep 27–Jan 2 period until 2026-10-18.

Mechanism: the backward search is capped at 56 iterations from anchor−1
(`gtfs.mjs:198`); 2026-10-18 is 57+ days before a Dec 14 build, so no
pattern is ever noted and the final map throws (`:214`). The build then
fails at `scripts/build-data.mjs:181`. This is the F1 shape (kind with no
service in effect) with the end staggered further before the build; the
nearest earlier Sunday exists in-period but is unreachable.

Related notes, not counted separately: with no Sunday service in the
current period at all but an OLD_SU ending 2026-11-28 before it
(probe `F1-noSU-in-period+OLD`), build 2026-12-08 → sunday=2026-11-22
[OLD_SU], and builds on Sundays (12-06, 12-27) → sunday=[] per R1. The
2026-11-22 pick is the stated nearest-earlier fallback reaching the
previous period because the current period has no Sunday to pick; there is
no in-period alternative. With no Sunday service anywhere before the build
(probe `F1-noSU-ever-before`), build 2026-12-08 throws — degenerate (no
earlier Sunday exists in the feed at all), distinguished from R2 where an
in-period Sunday exists.

## F2 — fixed

Exact prior calendar (probe `F2`): SU_CARRY Sun 2026-09-27..2027-03-27,
SU_OLD ..2026-12-19, SU_NEW 2026-12-20..2027-01-02; WK/SA_OLD ..2026-12-19,
WK_NEW/SA_NEW 2026-12-20..2027-01-02; NEXT_* from 2027-01-03.

- Build **2026-12-30 → sunday=2026-12-27 [SU_CARRY, SU_NEW]** — fixed:
  previously 2026-12-13 [SU_CARRY, SU_OLD] by majority vote across the
  boundary. Builds 12-20, 12-21, 12-27, 12-28 and 2027-01-02 all give the
  current-period Sunday pattern; build 2027-01-03 gives
  2027-01-03 [NEXT_SU, SU_CARRY] (new period in effect, carry-over still
  running, correct).
- Cohort variant (`COHORT-SPAN`, SU_LONG sharing the 2026-12-20 start with
  WK_NEW/SA_NEW ending 2027-01-02): builds 2026-12-21 and 12-30 →
  sunday=2026-12-27 [SU_LONG]. The modal-end period cap works here.

The only previous-period reach left is the stated nearest-earlier fallback
when the current period has no day of that kind at all (see F1 note,
2026-11-22 [OLD_SU]); the majority-vote crossing itself is gone.

## Within-kind — exact prior calendars fixed; sole-latest-start residuals remain

All three exact prior calendars now behave (probe `WK-trunc`, `SA-wrongpick`,
`SU-abort`, build 2026-12-14 on each):

- Weekday truncation: WK/SA/SU 2026-12-13..2027-03-27 plus EXTRA_WK
  2026-12-13..2026-12-16 → weekday=2026-12-17 [WK] (not [EXTRA_WK, WK]),
  saturday=2026-12-19 [SA], sunday=2026-12-20 [SU].
- Saturday wrong pick: SA 2026-12-13..2027-03-27, EXTRA_SA (Sat)
  2026-12-06..2026-12-16, WK/SU from 2026-12-13 →
  saturday=2026-12-19 [SA] (not 2026-12-12 [EXTRA_SA]).
- Sunday abort variant: SU ..2027-03-27, EXTRA_SU ..2026-12-16, exception
  on SU 2026-12-13 → sunday=2026-12-20 [SU], no throw.

Residuals: the fix works when the extra/spanning service shares the period
cohort's start or starts earlier (all cases above). When a same-kind extra
is the **sole in-effect service with the latest start**, it alone defines
`periodEnd` (`gtfs.mjs:142–143`), and both prior symptoms return:

### R3. Sole latest-start short extra truncates its kind

Calendar (`LATE-SHORT-EXTRA_WK`): WK/SA/SU 2026-12-13..2027-01-02,
EXTRA_WK Mon–Fri **2026-12-20..2026-12-27**, NEXT_* 2027-01-03..2027-03-27.

- Build 2026-12-14 → weekday=2026-12-14 [WK] (extra not yet in effect).
- Builds **2026-12-21 and 12-22 → weekday=2026-12-21/22 [EXTRA_WK, WK]**,
  although WK-only days continue to 2027-01-02. Saturday/Sunday are cut to
  the same Dec 27 bound but happen to have a single pattern each.

Mechanism: EXTRA_WK is the only service starting 2026-12-20, so
periodEnd = 2026-12-27 and the weekday bound is capped there
(`gtfs.mjs:146–151`); the 5 extra-pattern weekdays inside the bound beat
the un-sampled whole-period [WK] pattern — the same wrong typical weekday
as the original truncation, now via the period cap instead of the kind cap.

### R4. Sole latest-start spanning Sunday extends the bound; next period drawn early

Calendar (`LATE-LONG-SU_LONG`): WK/SA/SU 2026-12-13..2027-01-02,
SU_LONG Sun **2026-12-20..2027-03-27** (spans the Jan 3 boundary),
NEXT_WK/NEXT_SA/NEXT_SU 2027-01-03..2027-03-27.

- Build 2026-12-14 → sunday=2026-12-20 [SU, SU_LONG] (SU_LONG not yet in
  effect on the 14th; first Sunday pattern includes it from the 20th).
- Builds **2026-12-21 and 12-28 → sunday=2027-01-03 [NEXT_SU, SU_LONG]** —
  the next period's Sunday service drawn 13 days early (6 days early on
  the 28th), although WK/SA/SU of the current period end 2027-01-02.

Mechanism: SU_LONG is the sole latest starter, so periodEnd = 2027-03-27
and the Sunday bound extends with it (`:150–151`); the Jan 3 pattern shares
SU_LONG with the first Sunday pattern (Dec 27 [SU, SU_LONG]), so the
disjoint stop (`:180–183`) does not fire, and the NEXT_SU pattern
(Jan 3, 10, 17, 24, 31, Feb 7 and 14 within 56 days) outnumbers the single
in-period Sunday. Contrast `COHORT-SPAN` above: when the spanning Sunday
shares its start with the period cohort whose modal end is 2027-01-02, the
cap holds. The code comment's intent — "a carry-over service spanning both
periods must not extend the bound" (`gtfs.mjs:133–134`) — fails when the
spanning service is the sole latest starter because the bound is defined
from that sole service.

## F3 / F4 — pre-existing, unchanged (note only)

- F3 (`F3-overlapNEXT_SU`): NEXT_SU starts 2026-12-20 overlapping NOW_SU to
  2027-01-02, other kinds standard disjoint. Build 2026-12-08 →
  sunday=2026-12-20 [NEXT_SU, NOW_SU], exactly as in the prior report. Not
  worsened; R4 is the same overlap mechanism reached through the new
  period-end bound rather than a Dec-20 NEXT_SU start.
- F4 gap (old ends 2027-01-02, next starts 2027-01-10), build 2027-01-05 →
  weekday=2027-01-11 [NEXT_WK], saturday=2027-01-16 [NEXT_SA],
  sunday=2027-01-10 [NEXT_SU]. Unchanged.
- F4 before feedStart (feed from 2027-01-03), build 2026-12-08 → NEXT picks
  from 2027-01-03/04/09. Unchanged.
- F4 after feedEnd (feed ends 2027-01-02), build 2027-01-10 → throws
  `No typical weekday found…`. Unchanged and correct.

## Verdict

F2 is fixed. The exact prior F1 calendar (build 2026-12-28) and all three
exact within-kind calendars are fixed and covered by the new tests. But
two real remaining `representativeDates` defects in the same classes stand
at HEAD: (R1/R2) a missing kind returns an empty service set when the build
lands on that kind's weekday, and aborts when its last service ended more
than 56 days before the build — so **F1 is not fixed**; (R3/R4) a
same-kind extra that is the sole latest-starting in-effect service still
truncates its kind when short and draws the next period's Sunday early
when long — so the **within-kind finding is not fixed in full**. F3/F4 are
unchanged and are noted only.
