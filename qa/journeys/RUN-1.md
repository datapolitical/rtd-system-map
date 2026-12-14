# Rider journeys — Run 1 (first end-to-end run, #333 step 4)

One seeded run of the start-small slice (C1, C2, C4, V1, V2) through the
step-3 harness (`harness.mjs`), light theme, Chromium at 390×844, against
the real map at `/` with RTD's current data. Machine evidence:
`run-1/results.json` + `run-1/report.md`; pictures: `run-1/shots/`.

- Run: 2026-12-14T07:03Z, seed 333. Map build 2026-12-12 (`public/data`
  copy; its feed version `Sep26-37484-25-26-20261211-135420` is the same
  version the answer key downloaded for this run, sha256 `f10f761ad8f7…`),
  served locally with `npm run dev` beside `npm run dev:live`.
- Rider times: GTFS tasks at a held clock, Monday 2026-12-14 10:07
  America/Denver (17:07Z) — the next weekday service date in the feed.
  C2 at the real driving instant, its expected alerts recomputed from a
  fresh `Alerts.pb` just before the drive.
- Verdicts (confident-wrong first): **V2 wrong** · C1, C2, C4, V1 right.
  Total rider time 83 s of driving across the five tasks.

## V2 — wrong (severity: false information, per the key) — read the analysis

Prompt: “Which rail lines leave Union Station, and where does each go?”

| | Lines | Ends |
|---|---|---|
| Map said | A, B, C, E, G, N, W (card order W, B, E, A, G, C, N) | Jeffco · Westminster Station · RidgeGate · Denver Airport · Wheat Ridge Ward Station · Mineral · 124th – Eastlake |
| Answer key | A, B, C, E, G, N, W | 24 GTFS headsign/terminal strings (see `results.json`) |

The lines part grades **right**. The ends part grades **wrong**: exact
string-set comparison misses 21 key strings and counts 4 card strings as
extra. Read in pixels (`run-1/shots/V2-s04-expanded.png`, read for this
report), the card lists every line's outbound terminal correctly and
readably. The gap is in what the key asks for, not in what the map says:

- Only 3 of the card's 7 ends match a key string exactly (Denver Airport,
  Westminster Station, Wheat Ridge Ward Station).
- The other 4 are the same terminals under the name the map (and GTFS
  headsigns) use: Jeffco for “Jeffco Government Center Station”,
  RidgeGate for “Ridgegate Parkway Station”, Mineral for “Littleton /
  Mineral Ave Station”, and “124th – Eastlake” vs the key's “124th -
  Eastlake” (en-dash vs hyphen — the grader's `norm` does not unify them).
- The 21 missing strings are inbound-direction and per-track headsigns
  (“Union Station Track 1/2/7/8/11”, “C-Line Union Station”, “W-Line
  Federal Ctr”, “Westminster Station N-Bound”, …). No rider standing at
  Union Station can read those off the map; the station card shows
  outbound departures only, and route cards name ends without “Station”
  (except Union Station) — neither equals the key's set either.

Finding: the V2 ends check should grade terminal *stations* (identity),
not raw GTFS headsign strings. Left unchanged here on purpose — quietly
loosening the steps 1–2 grader to pass would hide the discrepancy; the
fix belongs in the answer key, with a regression test. Until then every
V2 run will report `wrong` on ends even when the map is substantively
right, and this report is the record of why.

## C1 — right

At Sheridan Blvd & W 35th Ave (stop 16468), route 51: the card reads
“51 to US36 & Sheridan — 10:25am, 10:55am”
(`run-1/shots/C1-s03-card.png`, read). Key: trip 116066243 at 10:25:57.
Transcribed “10:25”, 57 s inside the ±120 s tolerance.

## C2 — right (the “none” answer, with a positive control)

Route 37 at the driving instant: no active alert in `Alerts.pb`, and no
route alert mark drawn for 37 in Live (marks drawn that minute: 153, 8,
104L, ART, 72, 9, 12, 35, 76, 15, AB). The rider answer “none” (`[]`)
grades right. `run-1/shots/C2-s04-no-mark.png` (read) shows route 37's
card (“Not running now, starts 4:32am” — it was just after midnight
Denver) with closed-stop X marks elsewhere on the map but no badge on
the line.

Positive control for the tap branch (not a slice task): the same driver
steps against route 12, which had a drawn detour badge, tapped it, and
read the popup title “Route 12 detoured until Thu Dec 31 due to
construction.” (`run-1/shots/C2-control-route12-popup.png`, read).

Probe note (outside the slice, same morning): route 83L had an active
alert in `Alerts.pb` (“Change at Nine Mile Station beginning Mon Nov 30
due to construction…”, effect 8) but the map drew no mark for it and its
route card named no alert. A rider asking about 83L would hear nothing
wrong. The map deliberately does not draw unknown-effect alerts
(`live-alerts.js`), and this one is about parking rather than service;
recorded here as a rider-visibility observation, not graded.

Scope note: the C2 driver counts route-kind alert marks only (the
answer the task asks for). Closed-stop and elevator marks are drawn and
visible in the screenshots but answer a different question.

## C4 — right

Route 0L: Network card “Every 15 min”, panel headline “Every 15 min
weekdays, 9am to 3pm”; after turning Live on, the same card restated
“Every 15 min now” (`run-1/shots/C4-s06-live.png`, read). Both read as
`15-min-or-better`; the key's next-90-minutes and midday headways are
both 15. Artefact to know about: the Live pill in that shot says
“Live, 10 hr ago. Waiting for an update” because the held clock is
10 hours ahead of the relay's real snapshot timestamps. At the real
instant (C2's shot) the pill reads “Live, just now”. Not a map defect;
a consequence of holding the rider clock.

## V1 — right

At the airport station the card reads “A to Union Station — 10:12am,
10:27am” (`run-1/shots/V1-s03-card.png`, read). Rider answer: the A
line from Denver Airport Station. The key agrees (direct, line A).

## What this run does and does not prove

- The harness drives, transcribes and grades the slice end-to-end with
  per-step traces (the four cognitive-walkthrough questions per step)
  and screenshots; `npm run check:journeys` covers the extractors with
  planted-wrong controls.
- One run, one seed, light theme, simulated weekday morning (C2 real
  now). Dark theme, another seed and the planted-fault build check
  (issue “Done when”) are still to do.
- A1–A3 and R3 return `not-gradable` with reasons (screen-reader speech
  and the URL round-trip are not graded by this harness, per plan);
  other tasks outside the slice likewise until their drivers land.

Reproduce:

```sh
PORT=8788 npm run dev &  LIVE_PORT=8789 npm run dev:live &
npm run journeys:run -- --out qa/journeys/run-1
```
