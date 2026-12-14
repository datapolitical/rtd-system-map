# Independent re-review of PR #659 diff (d305b7e8...cf5a35e0)

Scope: `git diff d305b7e81f149b06fb9e662e188231c11583db0e...HEAD` — code in
`scripts/lib/gtfs.mjs` (`representativeDates`, lines 115–194 at HEAD), tests in
`test/tiers.test.mjs` / `test/refresh.test.mjs`, decision-log bullet, and the
`qa/357-january-rebuild/` evidence. Method: read the function and its consumers
(`scripts/build-data.mjs:181`, `refresh/check.mjs:87–94`), then ran the actual
HEAD `representativeDates` on small synthetic calendars (each row below is a
verbatim calendar that produces the quoted output). Relevant tests pass
(`node --test test/tiers.test.mjs test/refresh.test.mjs`, 18/18). No files under
review were edited.

## (1) Is the review comment resolved? — Partly. Cross-kind yes, within-kind no.

The cited case is fixed. `kindBounds` (gtfs.mjs:128–135) bounds each kind by
the earliest end/start among the in-effect services that run that kind, so a
weekday-only extra ending 2026-12-16 no longer cuts Saturday/Sunday short.
Verified with the PR's own test calendar (tiers.test.mjs:91–103): build
2026-12-14 returns Saturday 2026-12-19 [SA] and Sunday 2026-12-20 [SU].

But the same min-end mechanism still truncates (and can abort) *within* a kind,
because the bound is the minimum end date over all services running that kind
(gtfs.mjs:131), applied as a hard skip in the forward loop (gtfs.mjs:156):

- Weekday truncation, using the PR test's own calendar: build 2026-12-14
  returns weekday 2026-12-14 [EXTRA_WK, WK]. Forward weekday sampling stops at
  EXTRA_WK's end (2026-12-16), so the 3-day extra pattern beats the
  whole-period [WK] pattern that an 8-week majority would pick. The new test
  asserts only Saturday/Sunday, not weekday, so this is masked.
- Saturday wrong pick: `SA` 2026-12-13..2027-03-27, `EXTRA_SA` (Saturday only)
  2026-12-06..2026-12-16 (runs Sat 2026-12-12), WK/SU from 2026-12-13. Build
  2026-12-14: Saturday bound end = 2026-12-16, so the first main Saturday
  (2026-12-19) is skipped; the backward search (bound start 2026-12-06) finds
  only 2026-12-12 [EXTRA_SA] and returns it as the typical Saturday, missing
  `SA` entirely.
- Sunday abort variant: `SU` and `EXTRA_SU` (Sunday only) both
  2026-12-13..(2027-03-27 / 2026-12-16), plus one exception row on 2026-12-13.
  Build 2026-12-14 throws `No typical sunday found in the GTFS calendar`
  (gtfs.mjs:190): forward Sunday 2026-12-20 is past the bound end 2026-12-16,
  backward Sunday 2026-12-13 is an exception date, and earlier Sundays are
  before the bound start 2026-12-13 (gtfs.mjs:181).

So the global cutoff became a per-kind cutoff; services with different
validity ranges *inside* one kind still truncate/abort that kind.

## (2) Can a build still draw the next period early? — Yes.

Standard case checked first, and it works: with disjoint periods ending
2027-01-02 / starting 2027-01-03 (all kinds in effect together), builds on
2026-12-28, 12-30, 2027-01-01 and 01-02 pick only NOW services with dates
≤ 2027-01-02 (tiers.test.mjs:67–89), the backward Sunday is 2026-12-27
[SU], and a build on 2027-01-03 picks NEXT for every kind. The consumer
`scheduleDue` (refresh/check.mjs:88–94, unchanged by the diff) also behaves:
with meta dates {2026-12-28, 2027-01-02, 2026-12-27} it is null on Jan 2
Denver and due at Denver midnight Jan 3 (test/refresh.test.mjs:88–98).

Real findings, in order:

### F1. Kind with no service in effect falls back to the whole feed and draws the next period early (gtfs.mjs:131)

`kindBounds.end` falls back to `feedEnd` when no in-effect service runs that
kind. Calendar (all rows Mon–Sun flags as named):

- NOW_WK Mon–Fri 2026-09-27..2027-01-02; NOW_SA Sat same range
- NOW_SU Sun 2026-09-27..**2026-12-20** (Sunday service ends a week early)
- NEXT_WK/NEXT_SA/NEXT_SU 2027-01-03..2027-03-27

Build 2026-12-14 correctly picks Sunday 2026-12-20 [NOW_SU]. Build
**2026-12-28** picks Sunday **2027-01-03 [NEXT_SU]** — the next period, drawn
early. On 2026-12-28 NOW_SU is no longer in effect (gtfs.mjs:125), Sunday's
`runs` is empty, the bound becomes feedEnd, and the forward loop happily takes
the Jan 3 Sunday instead of treating Sunday as missing and using the backward
search (which would find 2026-12-20 [NOW_SU]). Same failure when the current
period has no Sunday service at all (build 2026-12-08, NEXT_SU from
2027-01-03 → picks 2027-01-03 [NEXT_SU]). Consumer impact: build-data.mjs:181
puts NEXT_SU trips into the Sunday tiers/shapes for a Dec 28 build;
`scheduleDue` does not prevent this (its built proxy is the minimum meta date,
2026-12-28 here, and it still only alerts on Jan 3 — verified: null Jan 2
Denver, due Jan 3).

### F2. Backward search can cross into the previous period (gtfs.mjs:132, 174–184)

The backward lower bound is the *earliest* start among in-effect services for
the kind, so any same-kind service that predates the current period lets the
56-day backward majority vote cross the period boundary. Calendar:

- SU_CARRY Sun 2026-09-27..2027-03-27 (spans both periods)
- SU_OLD Sun ..2026-12-19; SU_NEW Sun 2026-12-20..2027-01-02
- WK/SA_OLD ..2026-12-19; WK/SA_NEW 2026-12-20..2027-01-02; NEXT_* from 2027-01-03

Build 2026-12-30: Sunday is missing forward (Jan 3 > bound end Jan 2), and
backward bound start = min start (SU_CARRY, 2026-09-27). Backward Sundays are
{SU_CARRY, SU_NEW} ×2 vs {SU_CARRY, SU_OLD} ×6, so it returns Sunday
**2026-12-13 [SU_CARRY, SU_OLD]** — the previous period, contrary to the
"inside the same period" claim (gtfs.mjs:170–173, decision-log.md:5). This is
stale rather than early, but it is the wrong period; downstream, meta dates
{…, 2026-12-13} make `scheduleDue` report "period starting 2026-12-20 … (map
built 2026-12-13)" on a Dec 30 build (verified), i.e. the built date in the
alert is misleading even though a rebuild is genuinely warranted.

### F3. Forward bound caps the date, not the service set — overlapping next service still drawn (gtfs.mjs:156, 162) — pre-existing, not fixed

NEXT_SU starts 2026-12-20 while NOW_SU runs to 2027-01-02 (both run Sundays
Dec 20 and 27); all other kinds are the standard disjoint periods. Build
2026-12-08 picks Sunday **2026-12-20 [NEXT_SU, NOW_SU]**: the bound end
(2027-01-02, from NOW_SU, the only Sunday service in effect on Dec 8) admits
Dec 20, the pattern shares NOW_SU so the disjoint-stop at gtfs.mjs:162 does
not fire, and the overlap pattern (2 Sundays) beats the pure NOW pattern
(1 Sunday before Jan 2). NEXT_SU is drawn 12 days before it starts. Caveat:
both services genuinely run on Dec 20, and this behaviour predates the diff;
the diff's date cap does not address it.

### F4. Gap / feed edges still fall back to the whole feed (gtfs.mjs:122, 131) — pre-existing fallbacks preserved

- Gap between periods (old ends 2027-01-02, next starts 2027-01-10), build
  2027-01-05: `inEffect` is empty, bounds fall back to feedEnd, and all kinds
  are picked from the next period (Sun 2027-01-10, weekday 2027-01-11, Sat
  2027-01-16), drawn 5 days before they start. There is no in-effect period
  to draw instead, so this is a fallback-class edge rather than a wrong-period
  pick against an existing schedule.
- Build before feedStart (today 2026-12-08, feed starts 2027-01-03): the
  anchor clamp (gtfs.mjs:122, unchanged) picks the future feed from Jan 3.
- Build after feedEnd (2027-01-10, feed ends 2027-01-02): correctly throws
  `No typical weekday found…` — the backward search is correctly gated off
  when `inEffect` is empty (gtfs.mjs:175).

## Other checks

- Friday builds in the last week pick the Friday pattern as the typical
  weekday (e.g. build 2027-01-01 → weekday [FR, WK] on the MT/FR/WK split).
  This matches the PR's own evidence file and stays in the old period, so it
  is not counted as a finding here.
- The decision-log/comment claim "inside the same period" (docs/decision-log.md:5,
  gtfs.mjs:108–113) is overstated per F1/F2.
- No other correctness defects found in the diff: the forward loop's removal
  of the global `feedEnd` stop is compensated by the per-kind skip; exception
  dates are skipped in both directions (gtfs.mjs:157, 179); the new
  `scheduleDue` test (test/refresh.test.mjs:88) is consistent with
  refresh/check.mjs:87–94.

## Verdict

(1) The specific cross-kind regression from the PR comment is resolved and
tested, but the underlying issue is only partly resolved: the min-end bound
still truncates/aborts within a kind when same-kind services have different
validity ranges. (2) Yes — a build can still draw the next period early
(F1 is reachable with ordinary staggered end dates and no exceptions; F3/F4
are residual fallbacks). F1 and F2 are the actionable defects in this diff;
F3/F4 predate it.
