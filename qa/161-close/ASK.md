# #161 — release-approval request, prepared for Chris (not posted)

This is the concise ask #161 calls for after agent-owned QA. It is written
for the orchestrator to post (or hand to Chris) once the recheck PRs are
merged. No GitHub comment, issue, tag or release was made by this job.

## The ask

**Please approve v2.0 on the continuous map, or say what to hold it for.**
You are not being asked to repeat the zoom-band test matrix; the agent QA and
the parked-fault rechecks are below. This is the formal release approval
#161 requires before `v2.0` is tagged.

## Candidate

- `main` at the commit that merges the three recheck-only PRs:
  #651 (recheck A), #654 (recheck B) and the recheck-C branch (`jobs/892`).
- Base used for the C captures: `e5ffb6bb410011cebb10d6b8d8bab42165ed90f3`
  (2026-12-14). Build data: `2026-12-12T20:18:04.038Z`
  (GTFS `Sep26-37484-25-26-20261211-135420`).

## Parked-fault ledger (all ten)

| Issue | Verdict on the current map | Evidence / follow-up |
|---|---|---|
| #6 | **FIXED** — Civic Center hall, I-25 ramps, 17+GS, six #42 places | recheck A, `qa/161-recheck-a/`; closed |
| #7 | **FIXED on the map** — route numbers visible; DESIGN text now agrees | recheck A; closed |
| #34 | **STILL PRESENT** — hourly dark line still reads like an arterial (below 3:1) | recheck A; needs a new issue |
| #80 | **FIXED** — one street graph; all six done-when places clean | recheck B, `qa/161-recheck-b/`; closed |
| #82 | **FIXED** — halls clear, no ramp knots, JUMP loop truthful | recheck C, `qa/161-recheck-c/`; ready to close |
| #100 | **STILL PRESENT** — 483 curl gone but line ends ~20 m short of Gate B | recheck A; needs a new issue |
| #101 | **FIXED** — airport bus loop uniform thickness | earlier recheck at `23c0910`; closed |
| #114 | **STILL PRESENT (largely fixed)** — residuals LOW, worst N badge on 402×655 | recheck B; needs a new issue |
| #115 | **STILL PRESENT (narrow)** — opening zoom lands exactly on the z10 boundary | recheck B; needs a new issue |
| #194 | **FIXED** — first visit: 6 ground tiles, 93,702 B, no duplicate | `qa/161-recheck-c/probe-194.mjs`; closed |

So the “Parked” milestone has no open issue once #82 closes; four faults
still visible become follow-up issues against the new drawing, as #161 says.

## Passed checks and inspected evidence

- Recheck A: 54 current PNGs + 18 before PNGs + crops, 390×844, light/dark,
  real build data at `527bbfac`; read by the agent; no map code changed.
- Recheck B: 37 captures (plus 402×655 openings), 21 PNGs read; `#80`, `#114`,
  `#115` verdicts and a `/zoom/` probe; no map code changed.
- Recheck C: 44 captures (22 places × 2 themes), 19 read (plus a crop), `#82`
  and the `#194` byte probe; no map code changed.
- No page errors in the final capture set. C was served through a range-capable
  static server because `wrangler pages dev` answers PMTiles archive reads with
  `200` and no `Content-Range`; an earlier local attempt through it showed
  `Failed to fetch` and was replaced. `npm test` is run once in the C job:
  1731/1731 pass after `node scripts/vendor.mjs` (the first run's 2 failures
  were the empty gitignored `public/vendor/`, not the code).

## Unresolved tradeoff for the decision

Four rechecked faults are still visible. They are truth/readability faults,
not wrong identities, and each becomes its own follow-up issue:

1. **#34** — in dark mode an hourly route (the 120) is the same faint slate
   as a local road; rider can mistake it for an arterial. Readability.
2. **#100** — route 483's line stops about 20 m west of the Lincoln Gate B
   capsule; rider sees a gap at the terminus.
3. **#114** — mostly fixed; worst residual is the N badge clipped / Eastlake
   off-screen on a 402×655 opening. Short-phone framing.
4. **#115** — the opening zoom is exactly 10.000, on the drawing boundary;
   names and hub chips drop a hair early when zooming out. Smoothness.

Options for Chris:
- **Tag v2.0 now** on the merged recheck candidate, with the four follow-up
  issues filed in Fixes (this matches #161: still-present faults become new
  issues; it does not require fixing them before the tag).
- **Hold the tag** until the #34 dark hourly line and the #100 terminus gap
  are fixed (the two with a rider-visible truth/readability consequence),
  and tag with #114/#115 as follow-ups.

## After approval (orchestrator, not this job)

1. File the four follow-up issues against the current drawing (ready-to-post
   text is in `qa/161-recheck-a/REPORT.md` and `qa/161-recheck-b/REPORT.md`).
2. Post the ready-to-post comments and close #82 and #161.
3. Tag `main` with `git tag -a v2.0`, push the tag, and run
   `gh release create v2.0 --notes` listing the milestone's closed issues.
