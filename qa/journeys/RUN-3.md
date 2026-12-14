# Rider journeys — Run 3 (#333, after Run 2)

Seed 333, Chromium 390×844, both themes, against the current live build
(code through #591/#12 etc., `public/data` built 2026-12-12, GTFS feed
`Sep26-37484-25-26-20261211-135420`, sha256 `f10f761ad8f7…` — same feed
as Runs 1–2). Rider time Monday 2026-12-15 10:07 America/Denver, held
with Playwright's clock; C2 at the real instant. Servers on this job's
assigned ports (8790/8791).

- Machine evidence: `run-3-light/`, `run-3-dark/` (11 driven tasks each),
  `run-3-c2-83l/` (C2 baseline below), `run-3-explore-light/` (step 5,
  seed 3333) and `run-3-explore-1-light/` (superseded first draw,
  preserved as adjudication evidence).
- Verdicts, identical in light and dark: **C1 C2 C4 V1 V2 R3 P2 P4 R4 V4
  right; V3 wrong** (naming discrepancy, below).

## What Run 3 adds

**C2 rerun where the relay can bind (Run 2's gap).** On ports 8790/8791
the Live relay delivered snapshots (C2 graded in 10 s, not
`not-gradable`). The full-set draw picks route 37, which has no active
alert: map said `[]`, key agrees, `right` in both themes.

**Step-7 drivers (five new): P2, P4, R4, V3, V4.** All grade `right`
except V3 (below). Getting there fixed two key/generator defects, each
with a regression test that failed before:

- V4 as generated asked for the nearest *Park-n-Ride* but expected the
  nearest *facility* — Union Station's own transit center (0 spaces,
  66 m). The generator now picks the nearest facility with spaces > 0
  (41st / Fox Station, 500 spaces, 2,158 m). The harness now fetches
  RTD's ArcGIS facilities through the answer key when V4 is asked for
  (it never did before, so V4 was always skipped there). Probing the
  real map showed the rider path is search → open the matching result →
  read the card ("41st / Fox · 500 parking spaces", dark shot read), and
  facility names now grade by distinctive tokens, mirroring Run 2's
  terminal identity (shortened names pass; invented, dropped-token and
  generic-only names fail — tests).
- C3, P1, P3, R1, R2 remain honestly `not-gradable` with task-specific
  reasons in the harness (stop card shows next departures only; no
  address search; no single card enumerates the Sunday/15-min network).

**Step 5, seeded exploration pass** (`explore.mjs`, seed 3333). Final
draw: 8 stops + 4 stations + 4 routes beyond the 20 tasks, **16/16
right**. The superseded first draw is more instructive; every
non-`right` was adjudicated against pixels and the feed:

| Sample | Verdict then | Adjudication |
|---|---|---|
| route 10, Sunday headway | wrong | **Answer-key bug, fixed.** `windowHeadway` took the *sparsest* stop (61 min); busiest stops run 30 min in both directions (independent recount) and the panel rightly says "Every 30 min" (`run-3-explore-1-light/shots/route-10.png`, read). Key now measures busiest stop per direction, worse direction sets the route; regression test. |
| route 21, ends | wrong | **Answer-key bug, fixed.** A `"… via Evans"` headsign alias made the rider's "Evans" end ambiguous between Evans Station and the via terminal. Via-aliases no longer create ambiguity; regression test. |
| route 121, ends | wrong | **Extractor limitation, map correct.** The card reads "Nine Mile – 40th / Airport - Gateway Park" — the separator also occurs *inside* a terminal name, so `routeCardLine` splits it into three ends. Visible correct on the card (`run-3-explore-1-light/shots/route-228A.png`, read). Recorded for a future extractor fix (merge-to-terminal-count, disclosed); P4 shares the limitation. |
| station 33715 (Littleton / Downtown) | wrong | **Map/key discrepancy — filed as an issue below (D line).** GTFS serves C and D there; the card lists C only. |
| stop 33233 | unanswered | Pool artifact: alight-only terminus; card truthfully says "Trips end here. Nothing boards at this stop." (read). Pool now requires a boardable departure. |
| stop 22432 | unanswered | Pool artifact: next boardable bus ~6 h away; card truthfully says "No departures in the next 3 hours" (read). Pool now requires one within 3 h. |
| route 228A | unanswered | **Real search gap — filed below.** "Nothing matches 228A" for a published route variant. |
| station 35362 (final draw) | unanswered → right on retry | Driver artifact: the feed name carries a backtick ("Nat`L") and spaces around "@"; natural queries ("48th Ave Brighton") find the station first (probe). The exploration driver now retries with distinctive words, disclosed in its detail. |

## Discrepancies recorded, not filed as map faults

**V3 (both themes): card chip "FF" vs GTFS routes FF1/FF2.** The
expanded Union Station card lists bus chips 0 9 15 15L 19 23 83L 120X
**FF** FreeRide LD1 LX2 MetroRide (dark shot read); the key expects
FF1 and FF2 separately. The map groups the Flatiron Flyer branches
under one chip and departure headsigns still distinguish them, so no
false information reaches a rider — same class as Run 1's V2 naming
finding. Recorded here rather than loosening the key unilaterally.

**C2 route 83L baseline (`run-3-c2-83l/`).** Asked alone, C2 drew
route 83L, for which the feed has an active alert ("Change at Nine
Mile Station … construction", effect STOP_MOVED, parking effects
only). The map drew no mark — by design: DESIGN.md ("Only alerts in
effect now that change service are drawn. The rest are in the
panels") and `public/js/live-alerts.js` draw service effects only;
the panel surface is #13, unbuilt. The key counts every active alert,
so this draw grades `wrong` against a deliberate design line. Recorded
as a key-vs-design discrepancy (the C2 key could later be scoped to
service effects, or STOP_MOVED added to panels); not filed as a map
fault. Screenshots read: the 83L card is clean and readable with no
badge on the line, exactly as designed.

## Issues to file from this run

gh posting is blocked in this job's environment; the orchestrator
files these verbatim (evidence in this folder).

### Issue A — Search finds nothing for published variant route codes (228A, FF1)

Searching the map for **228A** or **FF1** returns "Nothing matches",
although both are published GTFS route names riders meet on buses and
timetables. Searching **228** finds the grouped route ("Lafayette /
Louisville / Broomfield"). The search index is built from the
directory's grouped route codes, so variant codes cannot be found.

Evidence: `run-3-explore-1-light/shots/route-228A.png` (search box:
"Nothing matches 228A"); probe of the live build 2026-12-14: queries
`228A` and `FF1` → 0 options, `228` → the grouped route first.
Rider consequence: a rider holding a 228A/FF1 timetable cannot find
the route by its printed code. Suggested direction: index variant
codes as aliases of their group route.

### Issue B — GTFS D line is absent from the map (directory, search, station cards)

RTD's GTFS publishes a D line (route `101D`, 20 trips in the feed, 5
per service day, 18th & California – Mineral). It appears nowhere on
the map: not in `directory.json` routes (118 entries, no D), not in
search ("D Line" returns unrelated stops and routes), and not on
station cards — Littleton / Downtown, which GTFS serves with C and D,
lists only C (chips C 30 36 59 66).

Evidence: `run-3-explore-1-light/shots/station-33715.png` (read);
feed counts from the answer key 2026-12-14 (5 D trips call at that
station on Monday 2026-12-15, 04:16–06:01). Rider consequence today
is small (C runs the same corridor every 15 min to Mineral; D's
downtown end differs), but a published line being wholly absent —
including from search — should be a decision, not an accident of the
build's route set. If D is intentionally unlisted, a note in the
data build would close this.

## Pictures read for this report

`run-3-c2-83l/shots/C2-s04-no-mark.png` (83L Live, no badge),
`run-3-dark/shots/V2-s04-expanded.png` (all seven lines + chips),
`run-3-dark/shots/V4-s03-card.png` (41st / Fox, 500 spaces),
`run-3-explore-1-light/shots/station-33715.png` (Littleton/Downtown,
C only), `…/stop-22432.png` ("No departures in the next 3 hours"),
`…/route-10.png` (panel: Sunday every 30 min), `…/route-228A.png`
("Nothing matches 228A"; 121 card behind it), the very first draw's
alight-only terminus card ("Nothing boards at this stop"; that draw
was superseded before archiving), and the final draw's
`station-35362.png` (verbatim feed name finds nothing; previous card
still showing).

## Environment notes

- The dev server's preflight warned that the copied `public/tiles`
  lacks some zoom folders; every screenshot in this run drew lines,
  labels and cards completely at the zooms used. Recorded, not graded.
- Every page logged three "Failed to fetch" page errors (also in
  Runs 1–2); snapshots, cards and grading were unaffected. Not
  rider-visible in the captures.

## What this run does and does not prove

- Steps 1–5 and most of step 7 now have drivers or a pass: driven
  C1 C2 C4 V1 V2 R3 P2 P4 R4 V3 V4 (V3 = naming discrepancy above).
- Still open in #333's done-when: step 6 real-rider/VoiceOver
  calibration (needs people and a real device; A1–A3 stay honestly
  `not-gradable` here), drivers for C3/P1/P3/R1/R2 (reasons recorded
  in the harness), and P5 (skipped; needs an independent street
  source). **The done-when is therefore not met** — commits are
  `Refs #333`.
- Two answer-key bugs the exploration caught are fixed with
  regression tests (`npm run check:journeys`, 45 tests); the final
  exploration draw is clean.

Reproduce:

```sh
PORT=8790 npm run dev &  LIVE_PORT=8791 npm run dev:live &
npm run journeys:run -- --ids C1,C2,C4,V1,V2,R3,P2,P4,R4,V3,V4 --seed 333 --theme light --out qa/journeys/run-3-light
npm run journeys:run -- --ids C1,C2,C4,V1,V2,R3,P2,P4,R4,V3,V4 --seed 333 --theme dark  --out qa/journeys/run-3-dark
node qa/journeys/explore.mjs --seed 3333 --theme light --out qa/journeys/run-3-explore-light
```
