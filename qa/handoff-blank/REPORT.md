# #891: the handoff stages each drawing with its own view

Evidence for `fix(891)` (see `docs/decisions/2026-12-18-891-handoff-blank.md`).
The scripts here reproduce it; `verify.sh` runs the whole set on a Mac job.

## What the change is

`drawing-handoff.js` now stages each drawing's MapLibre tile managers with
the live camera state projected at **that drawing's own zoom** (cached until
the center, bearing, pitch, roll or size changes), instead of the live
camera's matrices at that zoom. During a move it warms only the band and the
drawing above it.

## Mac (the named target environment), final build

- `steps.spec.mjs` continuous sweep, unmodified: **2 runs, both passed**
  (`phone-light`, `phone-dark`), 22.2 s and 21.7 s. `sweep1.log`, `sweep2.log`.
- Per-frame diagnostic (`diag.mjs`), Chromium on the Metal GPU and WebKit,
  light and dark, 2 reps each: **0 zero-ink frames** in all four runs.
- Handoff captures (`capture.mjs`, 16 pictures: z11 and z13, in and out, both
  engines, both themes): every one draws transit (band ink 453 to 1192).
  `*-z11-*.png`, `*-z13-*.png`, `capture-*.json`. Inspected by eye: chromium-light z11 in,
  chromium-dark z13 in, webkit-light z11 out, webkit-dark z13 out.
- Paired strict-4G first visit (`first-*.txt`, 3 reps each, median):
  main 3199 ms ready (3199 / 3169 / 3261), this build 3214 ms
  (3214 / 3153 / 3247); same 833 KB and 34 requests. +15 ms is inside the
  run-to-run spread.
- Paired Union Station pinch (`pinch-*.json`, 5 reps each, median):
  main mean gap 33 ms, p95 84 ms, longest frame ~139 ms, 3 frames over 50 ms,
  0 blank; this build 34 ms, p95 63 ms, longest frame ~140 ms, 4 over 50 ms,
  0 blank. p95 moved both ways run to run (main 51-84, this build 57-108); the
  longest frame is the same. No pinch regression, no blank frame.

## GitHub software-GL runner (supplementary)

The sweep check is timing-sensitive there and the same build measures very
differently from job to job (main itself has recorded 0 to 31 zero-ink frames
per theme). In the paired confirmation runs, main failed all 3 runs and this
build passed 2 of 3 (6 of 8 test executions). The per-frame record in every
zero-ink frame shows the band drawing hidden while the previous drawing is
still painted (`activeAfter` = previous, `allInk > 0`): the rider never sees an
empty map, but the incoming drawing can lag its band on a loaded runner. On
the Mac the check is clean.

## Unit checks

`npm test`: 2063 of 2064 pass. The one failure is pre-existing on main in this
checkout: `qa/operate/COVERAGE.md` is stale (evidence fingerprint differs).
