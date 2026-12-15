# Operating the map checks

One place to start when the question is "is this map right, readable and
usable, and what evidence do we have?" It ties together the checks that
already exist in this repo, names the tier each one belongs to, and says what
a green result does **not** prove. The generated [coverage
matrix](COVERAGE.md) and [command catalogue](COMMANDS.md) are kept in step
with the code by `npm test` and `npm run check:operate`.

This is the operating layer for issue #314. The research inventory, sources
and gaps are [INVENTORY.md](INVENTORY.md); the 39-class research catalogue
(F01–F39, with per-class checks, recall evidence and ranked gaps) is
[qa/314-coverage/REPORT.md](../314-coverage/REPORT.md), consolidated into
this branch from PR #652 with its counts updated to the runs below; the
fault-class taxonomy is [qa/rules/fault-classes.md](../rules/fault-classes.md);
the rule registry is [qa/rules/rules.md](../rules/rules.md); the evaluation
scope and calibration rules are [docs/evaluation.md](../../docs/evaluation.md).

## Start with the question

| You want to know | Run | Tier |
|---|---|---|
| Did this change break the logic or the rules registry? | `npm test` | no browser, seconds |
| Is the shipped drawing's frequency true to the feed? | `npm run check:frequency` | no browser |
| Does the whole built network match the feed's lines, stops, order and ends? | `npm run check:screen:data` | no browser, ~5 min |
| Did a detector get blinder? | `npm run check:recall` | no browser, ~6 min |
| Is any rule worse than the last accepted version? | `npm run check:screen:data -- --against baseline` | no browser |
| What does the page look like, and can a rider read it? | `npm run check:screen -- --url URL --set pins` | browser |
| Is the map accessible? | `npm run check:a11y` | browser |
| Is it smooth in use? | `npm run check:interaction` | Mac |
| Give me one verdict, with the limits named | `npm run evaluate -- --url URL` (or `--cheap`) | both |
| Is the published coverage claim still true? | `npm run check:operate` | seconds |

Every command, its prerequisites, cost, gate and output is in
[COMMANDS.md](COMMANDS.md). The short version: the no-browser tier is cheap
and can run anywhere; the browser tier needs `npm run dev` and Chromium; the
screen grid and interaction budgets need the Mac. Full accounts are in
[qa/checks/README.md](../checks/README.md),
[qa/screen/README.md](../screen/README.md),
[qa/recall/README.md](../recall/README.md) and
[docs/evaluation.md](../../docs/evaluation.md).

## What is measured, sampled and unmeasured

The honest summary is the point of [COVERAGE.md](COVERAGE.md). Three things
must not be blurred:

1. **Whole-network data checks** (truth, colour, shape, relations, steady)
   read every drawing and the feed. They are strong on geometry and data
   truth; they do not see rendered pixels.
2. **Browser pixel checks** (the screen suite, the browser specs) see what a
   rider sees but are **sampled**: a budget and a rotating seed choose views.
   A fault outside the sample is invisible to that run. Coverage records
   (`qa/602-coverage/`) show how much of the lattice a run actually measured.
3. **Named unmeasured classes** stay unmeasured, not "clean":
   - Live and Go vehicle/alert pixels (#591);
   - the judgment class: hierarchy, unexplained styles, unreadable Live state
     (#594);
   - cross-zoom contradiction candidates (confirmed case-by-case, never by
     candidate count; #310 closed with confirmation still open);
   - the whole district at pixel level beyond the sample (#602 added records,
     not a proof);
   - physical-phone performance, touch and assistive technology
     ([docs/verification.md](../../docs/verification.md));
   - truth that does not come from the pipeline that draws the map;
   - blind rider task success;
   - motion and smoothness on real hardware (#159).

No run here claims exhaustive detection. A pass means the checks that ran
found nothing they have a rule for, inside the scope they looked at.

## Findings: severity, deduplication, disposition

- **A screen finding is a `note` or a `fault`.** A kind becomes a fault only
  after a person judged a sample and at least 70% were real, with at least 10
  judged (or every finding, at least 6). Each family's `triage` record states
  the sample, rate and disposition. Starting as a note is not a dismissal.
- **Pins and finds are the ground truth.** A real fault is pinned in
  `qa/screen/pins*.json` or `qa/recall/finds.json`. A detector that misses a
  pin, or raises a fault where a control says none, is broken
  ([qa/recall/README.md](../recall/README.md)).
- **Planted faults prove the detector can fire.** They are reported separately
  from real finds, never added to a fault count.
- **Deduplication** happens in the stage that collects findings
  (`qa/screen/collect.mjs`) and in the nightly findings list, one group per
  kind/rule/target. The stable key is
  `family|kind|drawing|theme|target`.
- **Disposition and regression**: every fault has a location, a capture, a
  rule id and a measured value. A fix needs the before build, the after build,
  the detector evidence and the remaining limits
  ([docs/evaluation.md](../../docs/evaluation.md)). The recall baseline and
  `baseline-data.json` are ratchets: a detector change that lowers them is not
  done, whatever the raw finding count does.

## Schedule and gates

| When | What runs | Blocks? |
|---|---|---|
| Every push/PR | `npm test`; `npm run check:recall`; Worker bundle (`.github/workflows/test.yml`) | Yes |
| PR touching the build or `qa/screen/**` | data families and pins (`.github/workflows/screen-data.yml`) | Only on crash or a missed/raised pin, never on a new map fault |
| Nightly | live-site page health (`.github/workflows/checks-nightly.yml`) | Opens an issue, not a merge block |
| Nightly on the server | screen rules with no model, grouped for a person (`npm run check:nightly`) | Reports only |
| Weekly | data summaries, evidence collector and the sampled model look | Reports only |
| Manual / Mac | screen grid, plants, interaction budgets, browser evidence | Not automated by choice |

Branch-preview map checks are disabled (Chris, 2026-11-13). A green PR does
not mean the visual checks ran.

## Who updates what

The implementation agent owns routine evaluation, visual inspection and
regression QA ([docs/verification.md](../../docs/verification.md)). Chris is
asked only for a product tradeoff, a prepared physical-device check, or
release approval.

| Thing | Where | Who |
|---|---|---|
| A rule | `qa/rules/registry.mjs`, regenerated into `rules.md` | The agent changing the rule or detector |
| A fault class | `qa/rules/fault-classes.md`; a detector gets a registry kind | The agent who finds a new class |
| A real fault / control | `qa/screen/pins.json`, `pins-data.json`, `qa/recall/finds.json` | The agent who confirms it |
| A planted fault | `qa/screen/plant.mjs`, `qa/recall/plant.mjs` | The agent adding a detector |
| A threshold | The detector or its config, after triage | The agent, with the sample and baseline in the same commit |
| A baseline | `qa/screen/baseline-data.json`, `qa/recall/baseline.json` | The agent, only when a score rises |
| A command or tier | `qa/operate/catalog.mjs` | The agent changing the workflow |

If a check seems to need a project change to pass, that is a finding, not an
invitation to lower the threshold.

## Runs behind this page

Point-in-time record, not a standing guarantee. Re-run before relying on it.
On 2026-12-14, branch `jobs/880` from `e5ffb6b`, Linux runner, `public/data`
built 2026-12-12, current feed: `npm test` 1739 pass / 0 fail;
`npm run check:operate` exit 0; `npm run check:recall` exit 0 (18 of 34
historical Classic find:fixture pairs caught, 29 of 53 plants caught by
default and 36 of 53 when pointed at each place, nothing worse than
`baseline.json`); `npm run check:screen:data` exit 0 (5 families and plants
ok; 23 data pins: 19 found, 4 clean, 0 missed, 0 raised where a pin says not
here, 0 not run; 374.8 s, 2890 MB peak). The data run found 34 colour and 33
shape findings to triage, and no truth, relations or steady faults; counts
are findings, not confirmed faults. Not run: browser screen/plant grid, Live
pixels (#591), cross-zoom confirmation (#310), journeys, interaction on a
real GPU (#159), physical device/assistive technology, and human review; no
captures were read.

The [39-class catalogue](../314-coverage/REPORT.md) carries the same
2026-12-14 numbers (67 baseline faults, 23 data pins, 18 of 34 recall pairs,
29/53 and 36/53 plants) in its §1.3 and per-class verdicts; where the fresh
runs or the committed #590/#591/#592/#593 evidence supersede its original
`527bbfa` verdicts, the catalogue says so in place.

## Keeping this page true

```sh
npm run check:operate            # validate the matrix and catalogue
npm run check:operate -- --write # rewrite COVERAGE.md and COMMANDS.md
scripts/regen-coverage.sh        # rewrite, then validate, after merging main
npm test                         # the registry and operate tests
```

After merging `main`, run `scripts/regen-coverage.sh` and commit both pages.
The script rewrites them whole, so it also repairs conflict markers or the
duplicate fingerprint line a union merge leaves behind. Never add
`merge=union` for `COVERAGE.md`: `check:operate` rejects the duplicate line.

The validator refuses a command naming a missing npm script or file, a rule
in no category, an A-K group naming no registry rule, a gap with no rider
consequence or tracker, and a committed page that has drifted. That is the
process for adding newly discovered classes: add the class and its evidence,
then regenerate; the page cannot silently omit it.
