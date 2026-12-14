# Rider journeys — Run 2 (#333 follow-ups to Run 1)

Seed 333, Chromium 390×844, both themes, against the real map at `/`
with RTD's published data. This run closes the three items Run 1 left
open (README, "What comes next"): **V2 ends graded by terminal-station
identity**, a **dark-theme run**, and the **planted-fault build check**.
It also adds the first step-7 driver, **R3**.

- Machine evidence: `run-2-light/` and `run-2-dark/` (`results.json` +
  `report.md` + `shots/`), planted fault in `run-2-planted/`, R3 in
  `run-2-r3/`.
- Map build 2026-12-12 (`public/data`), feed
  `Sep26-37484-25-26-20261211-135420`, sha256 `f10f761ad8f7…` — the
  same feed version as Run 1. Rider time: Monday 2026-12-14 10:07
  America/Denver (17:07Z), held with Playwright's clock.
- Verdicts, identical in light and dark: **C1, C4, V1, V2 right**;
  **C2 not-gradable** (environment, see below). R3 (separate light run):
  **right**.

## Environment limit: C2 could not run in either theme

The assigned Live-relay port (8795) was already held by the unrelated
work-status page on this machine, so `npm run dev:live` could not bind
and no relay snapshot ever arrived. C2 therefore returned
`not-gradable` after its 90 s wait in both themes, exactly as designed
(never a guessed "no alert"). C4 still graded `right`: its tiers are
worked out from the local schedule, and the card restated
"Every 15 min now" without vehicle positions. **C2 needs a rerun on a
machine where the relay can bind before it counts as covered.** The
status page was not touched.

## V2 — right, by terminal identity (was: wrong on raw headsigns)

The card's answer is unchanged from Run 1 — lines W B E A G C N; ends
Jeffco · Westminster Station · RidgeGate · Denver Airport · Wheat
Ridge Ward Station · Mineral · 124th – Eastlake — read here in pixels
in both themes (`run-2-light/shots/V2-s04-expanded.png`,
`run-2-dark/shots/V2-s04-expanded.png`, both read for this report).
What changed is the key: `line-ends` now grades terminal **stations**
for each line-direction's dominant outbound end (7 on the real feed:
Littleton / Mineral, Jefferson CO Government-Golden, Denver Airport,
Wheat Ridge / Ward Road, Westminster, Ridgegate Parkway, Eastlake /
124th Ave), matching the card's shortened names by distinctive tokens.

The first real-feed run of the new key listed an 8th "terminal": a
short-turn pattern ending short of a line's end, which no station card
shows as a line's end. That definition was corrected to the dominant
outbound end per line-direction before these results; the correction
and its fixture test are in the commit history. Planted wrong answers
still fail: an invented terminal, a dropped terminal, the same
terminal named twice, and a generic word alone all grade `wrong`
(unit tests, `test/journeys.test.mjs`).

## Planted-fault build check — caught

A fault was planted in the built departures data only (the committed
code and GTFS were untouched): every built departure time for the C1
stop (16468) was shifted +37 minutes in `public/data/departures/177.json`
(37, not a multiple of the route's 30-minute headway, so the next-bus
clock genuinely moves). The C1 driver then read **10:32am** off the
card (`run-2-planted/shots/C1-s03-card.png`, read) against the answer
key's 10:25 from RTD's GTFS: verdict **`wrong`**, severity false
information (`run-2-planted/`). The original file was restored
byte-identical (sha256 `893ab127…` before and after), and the clean
controls in both themes read 10:25am and grade `right`. The whole
chain — built data → card → transcription → independent grader —
therefore catches a corrupted build, not just planted wrong answers
in unit tests.

## R3 — right (new driver)

The shared link `#14/39.755067/-105.002733` was opened, the settled
camera read (zoom 14.00 at the hub), then the same link reopened:
hash and camera identical both times, 0 m / 0 zoom from the expected
view (`run-2-r3/`, shot read: `R3-s03-reopened.png`). The page logged
"Failed to fetch" errors from the missing Live relay in this
environment; they do not affect the camera round-trip and are recorded
in the run's notes.

## Pictures read for this report

`run-2-light/shots/V2-s04-expanded.png`,
`run-2-dark/shots/V2-s04-expanded.png` (V2 card, both themes),
`run-2-light/shots/C1-s03-card.png` (51 at 10:25am),
`run-2-planted/shots/C1-s03-card.png` (planted 10:32am),
`run-2-r3/shots/R3-s03-reopened.png` (shared view at the hub).

## What this run does and does not prove

- V2, dark theme, and the planted-fault check: done, with regression
  tests that fail without the key change (`npm run check:journeys`,
  35 tests).
- C2 (Live alerts) is **not** covered by this run (relay port
  occupied, above). Run 1's C2 coverage stands; rerun C2 where the
  relay can bind.
- Still open (#333 steps 5–7): the random-exploration pass (step 5),
  real-rider/VoiceOver calibration (step 6 — needs people and a real
  device, not this harness), and drivers for the remaining tasks
  (C3, V3, V4, P1–P4, R1, R2, R4 — step 7). A1–A3 remain honestly
  `not-gradable` here.

Reproduce:

```sh
PORT=8788 npm run dev &  LIVE_PORT=8789 npm run dev:live &
npm run journeys:run -- --seed 333 --theme light --out qa/journeys/run-2-light
npm run journeys:run -- --seed 333 --theme dark  --out qa/journeys/run-2-dark
npm run journeys:run -- --ids R3 --seed 333 --theme light --out qa/journeys/run-2-r3
```
