# Independent confirmatory review of PR #659 at HEAD baf8c651 (residuals D1, D2, D3)

Scope: `qa/357-january-rebuild/rereview6-659.md` and
`git diff origin/main...HEAD`. The only code change from `def9ddef` is the
period-end rule in `scripts/lib/gtfs.mjs:142–150`: `periodEnd` is the
unique modal (strict-modal) end over all in-effect services, else the
lower median of the in-effect end dates (`ends[Math.floor((n-1)/2)]`).

Method: ran the actual HEAD `representativeDates` —
`rereview6-659-probe.mjs` verbatim (output
`rereview7-659-probe-output.txt`: 55 ok lines, failures EXACT 2, TIER2 9),
`rereview5-659-probe2.mjs` verbatim (`rereview7-659-probe2-output.txt`),
and `rereview5-659-probe.mjs` (asserted failures 0). Zero `THROWS` lines
in either rerun output. Existing tests pass
(`node --test test/tiers.test.mjs test/refresh.test.mjs`, 26/26,
including the new re-review-6 test). No source files were edited and
`build:data` was not run.

## Verdict per case

| Case | Verdict |
|---|---|
| E3 exact (`SA_CARRY` + `WK` to Jan 02, `SU_LONG`, NEXT Jan 03), builds Dec 13–30 | **Fixed.** All 7 builds give an in-period Sunday (`2026-12-13/20/20/27/27/27/27[SU_LONG]`), never `NEXT_SU`. Jan 02 is strict modal 2–1. |
| R3T exact, builds Dec 14, 20, 21, 22 | **Fixed.** Weekday `2026-12-28[WK_CARRY]` on Dec 20–22 (Jan 02 strict modal 2–1); Dec 14 → `2026-12-14[WK_CARRY]`. |
| E1 exact, flagged builds Dec 20, 21, 27, 28 | **Fixed.** Sunday `[SU,SU_LONG]` in period, no `NEXT_SU`; weekday `2026-12-18[WK]`, Saturday `2026-12-19[SA]`. In-effect SU Jan 02 vs SU_LONG Mar 27 tie → lower median Jan 02. |
| E1 exact, build Dec 14 (D1a abort) | **Abort fixed.** No throw; `saturday=2026-12-19[SA]`, `weekday=2026-12-14[WK]`. Ends WK Dec 18 / SA Dec 19 / SU Jan 02 tie 1–1–1 → lower median Dec 19 (was tie-earliest Dec 18), so Saturday is inside its bound. |
| E1 exact, builds Dec 14 and Dec 19, Sunday set (D1b) | **Not fixed exactly, in period.** Both give `sunday=2026-12-13[SU]` instead of `2026-12-20[SU,SU_LONG]` — lower median Dec 19 (Dec 14: 3-way tie; Dec 19: SA Dec 19 vs SU Jan 02 tie) still caps the Sunday bound at Dec 19, excluding Sun Dec 20. No abort, no `NEXT_SU`, date is current-period; the pick is stale and omits `SU_LONG`. Same result with Sep 27 long history (tier-2 C lines), where Saturday is now correctly Dec 19 too. |
| Standard disjoint periods (5 services/period) | **Pass.** Dec 14/28/30 and Jan 02 pick NOW services ≤Jan 02; Jan 03–04 pick `*_3883` from Jan 03. No early NEXT, no abort. |
| Single-stagger variants (tier-1 in probe: one missing kind, sole spanning/extra service, spanning-start matrix) | **Pass.** All tier-1 lines ok, including E1 with only WK missing (Dec 14 → `2026-12-20[SU,SU_LONG]`) and only SA missing (Dec 21), E3 with SA missing, R3T with only SU missing, and the SU_LONG start-date matrix. Strict modal Jan 02 (2–1), or Jan 02–Mar 27 tie whose lower median is Jan 02. |
| D2 — R3T with both other kinds missing; two-extras 2–2 tie | **Not fixed.** Still truncated: build Dec 21/22 → `weekday=2026-12-21/22[EXTRA_WK,WK_CARRY]`; two-extras → `[EXTRA_WK,WK]` / `[EXTRA_SA,SA]`. Lower median of a 1–1 (resp. 2–2) tie is the extras' Dec 27, same as tie-earliest. |
| D3 — majority spanning (BEFORE, E2, E6) | **Not fixed.** Mar 27 is strict modal, so `periodEnd` extends into the next period and NEXT is drawn early, exactly as at `def9ddef`. |

## Bar assessment

**No abort, empty pick, or wrong-period pick on any bar case** (exact
prior calendars, standard disjoint periods, single-stagger variants):
zero throws across both rerun probes, and every EXACT/STD/TIER1 pick is
in its build period with no `NEXT_*` drawn early. The one bar-calendar
imperfection is the E1 Dec 14/19 stale Sunday `2026-12-13[SU]` flagged
above: in-period and non-aborting, but it omits `SU_LONG`.

**Only doubly-contrived cases remain, and they are not blocking** (no
build aborts on any of them):

- The E1 Dec 14/19 stale Sunday needs multiple kinds missing plus a tie:
  WK and SA both end early at distinct dates (Dec 18 / Dec 19) while SU
  runs to Jan 02, so no end is modal and the lower median lands on
  Dec 19. With only one kind missing (the single-stagger variants) the
  exact Sunday is picked.
- D2 needs both other kinds missing at the build *plus* a tie that
  leaves the Jan 02 services without a strict modal share (1 of 2,
  resp. 2 of 4); the exact R3T calendar and its one-missing-kind
  variants pass.
- D3 needs a majority of in-effect services spanning into the next
  period — the pre-existing F3 overlap shape (strict-modal Mar 27);
  a single spanning service, or a spanning service tied with Jan 02
  services, passes.

F3/F4 note-only lines unchanged. D1's abort is gone; D2 and D3 are
unchanged from `def9ddef`.

## Verdict

Per the stated bar, **fixed where it counts**: E3 exact, R3T exact,
standard disjoint periods, and all single-stagger variants pass; E1
exact no longer aborts on Dec 14 and draws no `NEXT_SU` on Dec 20–28.
The remaining failures are only the doubly-contrived ones named above
(E1 Dec 14/19 stale Sunday under two diminished kinds plus a tie, D2
under two missing kinds plus a tie, D3 under a spanning majority), none
of which aborts a build, so none is blocking.
