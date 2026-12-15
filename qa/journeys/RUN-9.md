# Rider journeys — Run 9: R1 rerun on current main (#333)

Seed 333, Chromium 390×844, light. Rider time Tuesday 2026-12-15 10:07
America/Denver, held with Playwright's clock, so R1's Sunday is 2026-12-20.
Base commit `2ea17727` (current `main`, with #736 and #741 merged), run as
queue job **1212** (`mac/333-r1-rerun2`) on GitHub macOS.

- Machine evidence: `run-9-r1/` (`report.md`, `results.json`, three shots,
  `site.log`).

## R1 — right

Prompt: *Show the Sunday network: which lines run every 30 minutes or
better at midday on Sunday? List them.*

Rider path: open the Key and pick Sunday, then work through the route
directory: search each route, open its card, unfold “Times through the
week”, and read the Sunday row. 131 routes were read in 507 s; 99 stated a
Sunday headway and **43** were 30 minutes or better as the cards stated
them.

| | Map (read off 131 cards) | Answer key (GTFS) |
|---|---|---|
| Routes at 30 min or better | 43, including **FF** and **JUMP** | 43, including **FF1** and **JUMP** |

The grader reports no missing and no extra routes. **Verdict: right.**

## Changed verdicts since Run 6

Run 6 was **wrong** on the same seed and task:

| Run | Verdict | Grader |
|---|---|---|
| 6 | wrong | `missing: [ff1, jump]`, `extra: [ff]` |
| 9 | **right** | `missing: []`, `extra: []` |

- **FF vs FF1** — cleared by #741: a family chip grades as its variant
  subname. The map still draws the Flatiron Flyer family as `FF` (“Every
  30 min”), and that now grades as the key's `FF1` (also 30 min).
- **JUMP** — cleared by #736: the card now says **“Every 30 min”** on
  Sunday and the key computes **30**, so the route is on both lists. Run 6
  had the card at 35 against the key's 29.

## The first attempt, discarded

Job 1209 ran the same script but let `scripts/job-prepare.sh` reuse the live
build's `public/` (the queue unpacks `public/{data,poster,tiles,vendor}`
from the deployed build). That data was built `2026-12-14T19:45:13Z`,
before #736 merged, and the screenshots came out byte-identical to Run 6's:
JUMP still read 35 and the grader still reported `missing: [jump]` (FF was
already cleared). The build, not the driver, was stale. Job 1212 therefore
removed `public/data` and `public/tiles` first, forcing `npm run build:data`
on the current code (map built `2026-12-15T09:10:41Z`), then recut tiles,
restamped the opening view and drove the journey. Only job 1212's output is
kept.

## Unchanged follow-ups (not part of this verdict)

- Routes **131** and **D** still return no route result in search. D is the
  already-filed missing D line (#697); 131 is not in the key's Sunday list,
  so neither changes the verdict, but a rider cannot search them.
- `SKIP` now states “Every 19 min” on Sunday (Run 6: 15); it is still under
  the 30-minute line, so the list is unchanged.

## Pictures read (all three, by me)

- `shots/R1-s01-open.png`: the light map draws its transit lines and names
  (no blank bands), so the run is on a real drawing.
- `shots/R1-s02-sunday.png`: the Key is open and its time line reads
  “Showing Sunday, 9am to 3pm”, with Sunday picked.
- `shots/R1-s03-result.png`: the last route card after the sweep, with the
  folded week panel opened.

## Principles

From `docs/principles.md`, in priority order:

> 1. **Nothing a rider acts on is wrong:** which line, which station, how
>    often, where it goes. A drawing may be tidied; a fact may not.
> 2. **It is a pleasure to use, and everything can be read.** Second only
>    to the facts.

The verdict is graded against RTD's own timetable, never the map's claim
(principle 1), and the run records taps, seconds and the rider's readable
path (principle 2).
