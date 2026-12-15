#159 — one full no-browser data-checks run (all families together)

Job 1094, worktree on branch `mac/159-full-run`, base `9453f7d0`. ONE run, no
`--only`, no piecewise family splits (counterpart to job 1073's piecewise logs):

```
node qa/screen/data-checks.mjs --out qa/.scratch/screen/data-full > qa/screen/notes/full159/data-checks.log 2>&1
```

job-prepare: **absent** — `package.json` has no `job-prepare` script and
`scripts/job-prepare` does not exist (see `head.txt`). Dependencies were NOT
reinstalled (no `npm ci`/`install`): `node_modules` and `public/data` were
present, so the run proceeded. No servers were started (no-browser run; ports
8788/8789 unused). Provenance note: the harness tool call launching the run
was interrupted mid-run, but the run's own processes were left untouched and
finished on their own — the parent shell appended `EXIT_CODE=0` to the log;
this session only polled those exact PIDs to completion. Detector thresholds
and rules: **unchanged**.

## Principles judged against (docs/principles.md, quoted)

> 1. **Nothing a rider acts on is wrong:** which line, which station, how
>    often, where it goes. A drawing may be tidied; a fact may not ("It looks
>    designed" under "Objective", "Zero maintenance", "Data").

> 2. **It is a pleasure to use, and everything can be read.** Second only to
>    the facts (Chris, 2026-12-12: "UX is the most important thing other than
>    it being informationally accurate"). Every pan, zoom and tap answers at
>    once and stays smooth on a mid-range phone; whatever a rider pans or zooms
>    to is already drawn; nothing makes them wait, hunt or tap twice. Contrast
>    and size hold in light and in dark, on a phone ("Quality floor", "Smooth
>    in use", "Dark mode", "Phones first").

## Result: EXIT_CODE=0, run time 314.8 s (summary `made` 2026-12-15T00:25:03.773Z)

Findings total **2832** (75 fault, 2757 note; `findings.json` stays in
`qa/.scratch/screen/data-full/`, count recorded here per task).

| family | status | faults | notes (findings) | time | peak memory |
|---|---|--:|--:|--:|--:|
| truth | ok | 0 | 2 | 3.0 s | 459 MB |
| colour | ok | 35 | 234 (269) | 10.2 s | 964 MB |
| shape | ok | 40 | 1661 (1701) | 84.0 s | 2324 MB |
| relations | ok | 0 | 559 | 187.7 s | 911 MB |
| steady | ok | 0 | 301 | 5.6 s | 636 MB |
| plants | ok | 0 | 0 | 24.3 s | 852 MB |

Peak family: shape at 2324 MB. No family failed. Faults by kind:
colour-close 35, shape-direction 31, shape-off 9 (all other kinds note-only —
see `summary.json`). Log tail verbatim:

```
[data-checks] done in 314.8 s; output in /Users/myagent/mac-jobs.noindex/1094/wt/qa/.scratch/screen/data-full
EXIT_CODE=0
```

## Data pins (24 pins, qa/screen/pins-data.json): 20 found, 4 clean, 0 missed, 0 raised, 0 not run

Full rows in `score.json`: all 24 judged (`ok: true`).

- Found (20): d01 shape-direction drawing 1 (1), d02 drawing 1.5 (1),
  d07 E~N colour-close (8), and all 17 plant pins d08–d24 (counts 1–120;
  d20 truth-bus-missing matches 120).
- Clean / controls absent as pinned (4): d03 downtown-direction not in finer
  (2–4), d04 line D not drawn, d05 express colour 1.5→2, d06 rail contrast
  under 3:1 light.
- Missed: 0. Raised where a pin says "not here": 0. Not run: 0 — every family
  ran in this single invocation, unlike job 1073's piecewise runs where
  2–7 pins were not run per piece.

## Plants result — bundle-gap plant: YES, it fires; clean = 0

- Pin d24 `planted-bundle-gap`: **found, count 2, cleanCount 0**.
- `plants.json` bundle-gap: planted 2 findings, clean **0**. Both at drawing 4
  (zoom 16.6): E-and-R pairs at 39.53162,-104.86951 (run 5208 px) and
  39.59027,-104.88270 (run 16884 px), each "0.50 pitches apart … ink sits
  -2.8 px apart instead of the designed 2.5 px" (measure gapPx −2.75,
  designGapPx 2.5, pitchPx 10.5). No bundle-gap finding on the clean data.
- Sibling bundle plants also fire with clean 0: bundle-flip (d22, 2 planted /
  0 clean) and bundle-join (d23, 1 / 0). All 17 plant pins found with
  cleanCount 0 in `score.json`.

## Zooms / drawings sampled

Eight drawings across all families: **0, 1, 1.5, 2, 2.5, 3, 3.5, 4**, shown in
the log as zooms **9.90, 10.90, 11.90, 12.90, 13.90, 14.90, 15.90, 16.60**
(shape and relations print the mapping per drawing; steady runs the 8 drawings
in light and dark). `summary.json` byDrawing also records the between-drawing
steps (0>1, 1>1.5, 1.5>2, 2>2.5, 2.5>3, 3>3.5, 3.5>4) and `-` (no drawing).

## Files in qa/screen/notes/full159/

- `data-checks.log` — the single run's full stdout/stderr + `EXIT_CODE=0`
- `head.txt` — header written before the run (job-prepare absent, deps present)
- `summary.json`, `score.json` — copied run outputs
- `report-run.md` — the run's own report table (kept under this name so this
  file can be `report.md`)
- `plants.json` — planted-fault detail (bundle-gap gapPx evidence)
- `report.md` — this file
