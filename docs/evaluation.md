# Evaluation scope and evidence

The ordered principles in DESIGN.md determine priority; evidence determines
which claims are justified. A passing command covers only its stated scope.
[qa/operate/README.md](../qa/operate/README.md) is the command and tier
runbook; its generated [coverage matrix](../qa/operate/COVERAGE.md) indexes
every registered rule and fault class to its check, pin or plant, and names
what remains unmeasured.

**If you are an outside contributor,** the short version is in
[CONTRIBUTING.md](../CONTRIBUTING.md): run the checks your change needs, keep
before/after pictures for a drawing change, and say what you ran in the pull
request. This page is the fuller standard, used by the maintainer's
implementation agent. Its tables name the smooth-zoom trial, which is retired;
they are kept as the evidence record for that version, not as a second map a
contributor must check.

| Profile | Target | Required scope |
|---|---|---|
| Current sheets | `main`, `/` | Five scales: 8.75, 10, 12, 14, 16; actual settled camera; both themes; selection, theme/reload/clear |
| Smooth-zoom trial | `zoom-154-merge`, `/zoom/` | Both offset/drawn modes and themes; endpoints 12/14, boundary sides 12.99/13.01, fractional samples; selection, reversal and motion separately |
| Historical Classic | Frozen fixtures / `classic-archive` | Detector regression only; cannot establish acceptance of either active version |

The district sheet fits the viewport and can settle above 8.75. Record the
actual camera. The trial covers 12–14, not the eventual full zoom range.
Choose hub, shared-track and terminal examples from data, plus reproducible
samples of all served stations with a recorded seed. After tuning one sample,
use another seed as a held-out check and retain failures. Use whole-feature
checks wherever possible; screenshots always remain samples.

## Priority and evidence for a fix

Follow the principles: false rider information, unreadability/access,
frequency hierarchy, ambiguous association, instability/crowding, then polish.
Severity is rider consequence, not detector hit count. Name the rider question
when scoring usefulness. Each meaningful change records:

1. **Problem:** rider consequence, principle, affected version and priority.
2. **Before:** commit/data hashes, reproducible camera/theme/selection and a
   failing assertion or inspected capture. Preserve this original bad case.
3. **After:** the same observation, neighboring cases and regression results;
   explain how they demonstrate resolution of the rider problem.
4. **Detector evidence:** the check catches the original/planted fault and
   passes known-good controls. Include an unfamiliar location where sampling
   caused the miss. Never lower a threshold to make a candidate pass.
5. **Limits:** exact coverage, remaining faults, unavailable measurements and
   reviewer identity. A second run by the author remains self-review.

Broad geometry/labeling changes need a distinct review before unqualified
visual acceptance. If unavailable, retain the gap and continue routine
engineering without asking the user to repeat the matrix.

## Calibration

Keep the existing Accurate/Legible gates, score minimums and no-regression
rule. Cite the worst observed example for each judged row. An applicable
unmeasured gate or row prevents an overall pass; never invent a 2 or 3.

Distinguish published standards, research principles and project choices.
WCAG contrast ratios are standards; label continuity has research support;
particular pixel tolerances are project choices needing calibration. Retain
good, bad and borderline examples and threshold rationale. Preference scores
do not establish rider task success.

Primary references: [WCAG contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html),
[dynamic labeling continuity](https://cs.nyu.edu/visual/home/pub/infovis06.pdf),
and [Roberts on schematic-map evaluation](https://repository.essex.ac.uk/11368/1/Roberts-Theoretical.pdf).

Report known-fault and planted-fault detection separately, by kind, with
denominators and default-versus-targeted scans. Keep undetected classes visible
when a regression baseline passes. Measure false alarms with triaged controls;
unexplained findings are neither automatic false positives nor confirmed
defects. Synthetic controls do not establish real-world precision.

## Reproduce and retain

With the selected server running:

```sh
npm test
npm run check
npm run check:evidence -- --url http://127.0.0.1:8788 --profile sheets
npm run check:evidence -- --url http://127.0.0.1:8879 --profile smooth-zoom --source-root <trial worktree>
node qa/evaluation/review.mjs qa/.scratch/evaluation/smooth-zoom/report.json
```

The collector hashes served inputs against the selected source checkout and
saves audits, requested/actual cameras, rendered-label metadata, controls and
screenshots to `qa/.scratch/evaluation/<profile>/`. Use `--seed 22` for a
separate sample and `--out` to preserve a distinct run. Findings or errors
produce nonzero exit status. Overall acceptance always remains incomplete
until the applicable rubric evidence is supplied and reviewed.

The whole-feature sheet audit imports no drawing helpers. It checks station
identity against pre-drawing data, duplicate marks, served-station/name
presence on sheets 2–4, route identity, whole-sheet letter presence and all
stops' proximity to their own routes. Distinct platforms and low-scale
omissions are allowed. The 12 CSS pixel stop envelope is a generous diagnostic
project choice; findings need classification before judging a gate. Input
already passed through the pipeline, so this is not independent GTFS truth.

`review.mjs` compares common rendered station-name anchors across consecutive
sampled trial zooms. It writes `transition-review.json` and fails on anchor
changes. The screenshot-confirmed trial flip is retained as a real regression
fixture alongside synthetic/control tests. This applies to continuous zoom,
not deliberate layout changes between discrete sheets.

Static captures do not establish motion quality. Run the trial's existing
motion/selection/spacing checks too. Emulation and software rendering do not
establish physical-phone performance, touch behavior or VoiceOver speech.

Commit a dated card in `scorecards.md` and a durable PR/CI evidence artifact.
Scratch files alone are not a handoff artifact. See the current coverage
inventory in [qa/evaluation](../qa/evaluation/README.md).

## One command, one verdict

`npm run evaluate -- --url <preview>` runs the checks this repo already has and
reconciles their results into the rubric in DESIGN.md ("Design review rubric"):
the Accurate, Legible and Smooth gates and all ten rows, each `pass`, `fail` or
`unmeasured`, with its worst example and a link to its evidence.

```sh
npm run evaluate -- --url http://127.0.0.1:8788   # browser tier
npm run evaluate -- --cheap                      # no browser
npm run evaluate -- --cheap --only tests,sheet-audit
npm run evaluate -- --url URL --with drawn-checks,accuracy
```

- The cheap tier is the no-browser one: unit tests, the sheet audit, the screen
  data families and their pins, and the recall score. The browser tier adds the
  evidence collector, the accessibility check and the interaction check.
  `--only` and `--skip` name checks; `--with` adds optional ones. Every report
  says which tier ran and lists what it could not see.
- The unmeasured list comes from one source,
  `qa/evaluation/rubric.mjs`, which `qa/evaluation/run.mjs` also reads: the two
  collectors cannot disagree silently.
- It writes `qa/.scratch/evaluation/verdict/evaluate.json` and `evaluate.md`
  (or `--out`), with a fingerprint of the build (commit, data hashes and
  evaluator code). It exits nonzero on a failed gate or a missed or raised data
  pin.
- It never invents the rubric's 0-3 row scores. A row stays `unmeasured` unless
  a check covers the whole row or a review card (`--card FILE`) judged it; a
  failed check caps it at `fail`. A card is JSON:
  `{"reviewer": "...", "rows": {"Useful": {"verdict": "pass", "worst": "..."}}}`.
  An unmeasured applicable gate or row prevents an overall pass.
- A deliberately corrupted build flips the Accurate gate: the sheet audit
  (`qa/evaluation/build-audit.mjs`) reads every drawing against the
  pre-drawing data, and a deleted station is a `missing-station` finding. The
  `stray-stop` 12-pixel envelope stays a diagnostic, not a gate, until it is
  triaged.
- A review request carries that version's one verdict beside its pictures
  (#607): the manifest embeds the overall word, the three gates, the failing
  rules in plain words and the build commit, and `shotctl publish` refuses
  one without them or with a verdict whose commit does not match the build
  the pictures show — the refusal names the missing report and this command.
  `shotctl publish --evaluate evaluate.json` (and `shotctl ask --evaluate`)
  derives the summary from the report instead of carrying it by hand; an
  item whose ask was measured carries the value as `measured`. The review
  page shows the gates, the failing rules, the commit and a link to the
  full report.

## The screen suite

`qa/screen/` judges the map by what a rider's phone shows, and by the data behind
it. It was built after a person found about thirty faults in five phone
screenshots that no automated check had reported. It reports first: nothing in
it blocks a merge (the one exception is below). The full design is
[qa/screen/README.md](../qa/screen/README.md); the published sources it takes its
rules from are listed in
[qa/screen/notes/map-evaluation.md](../qa/screen/notes/map-evaluation.md).

**Stages.** Views are chosen (`grid`), a real browser captures each (`capture`),
pixels become numbers (`measure`), detectors turn those records into findings
(`detect/`), `collect` merges findings into one per fault and compares them with
the last run, and `score` checks the result against known faults. The browser
stages run on the Mac. The detectors, the scorer and the families below need no
browser and run anywhere Node runs.

**Families that need no browser** (one command, `npm run check:screen:data`):

| Family | What it asks |
|---|---|
| truth | Does the map show the network RTD's feed describes: lines running, each line's stations, order and ends, bus routes? |
| colour | Are two lines that run side by side or meet too close in colour, in normal vision or a colour-vision simulation, in either theme? |
| shape | Is each drawing an accurate simplification: direction, off-street, joins, jumps between drawings, rail, what was kept? |
| relations | Do the drawn lines keep the real relations: loops, which side, crossings, false transfers, spacing? |
| steady | Is the same thing the same at every drawing and in both themes: present, same colour, contrast against the ground, route colour against the feed, and is the feed itself in doubt? |

**Severity.** A finding is a `note` or a `fault`. A kind counts as a fault only
after its findings were looked at one by one and at least 70% showed something
untrue, with a minimum sample: at least 10 judged, or, when a whole run raises
fewer, every one of them and at least 6. A kind under that bar is a note; its
record in the family's config (`qa/screen/lib/*-config.mjs`, `triage`) states
the sample, the rate and the disposition (a fault with its threshold rationale,
a rule to repair, a kind to retire, or too few to judge and what would give it
evidence). "Too few to rate" is never left as a verdict. Notes are listed and
counted; only faults are compared with the baseline.

**Known faults.** `qa/screen/pins.json` holds faults people found on the screen
(scored by `score.mjs`). `qa/screen/pins-data.json` holds the ones the
no-browser families must keep finding, each with where it came from, a few that
must stay absent ("not here"), and planted faults put into the real data. A
checker that misses a pin, or raises a fault where a pin says none, is broken
(see the first rule of [Calibration](#calibration)).

**Run it.**

```
npm run check:screen:data                          # all five families, then the data pins; about 5 minutes
npm run check:screen:data -- --only truth,colour   # some families (pins of the others are "not run")
npm run check:screen:data -- --against baseline    # also list faults that are new and faults that are gone
npm run check:screen:data -- --update-baseline     # rewrite qa/screen/baseline-data.json (all families, none failed)
npm run check:screen -- --url URL --set smoke      # the browser stages; see qa/screen/README.md "How to run"
npm run check:recall                               # a change to a detector's rule or threshold
node --test test/screen-*.test.mjs                 # unit tests, no browser, no full run
```

**Where outputs go.** Browser runs write to `<out>/` (default under
`qa/.scratch/screen/`): `findings.json`, `crops/`, `score.json`, `summary.json`.
The data checks write `qa/.scratch/screen/data/`: `findings.json` (one list, with
family, kind, drawing, theme, target, severity), `summary.json` (counts by
family, kind, drawing and severity, with the time and peak memory of each
family), `score.json` (the data pins), `report.md`, and `changes.json` with
`--against`. Each family's own script still writes its own folder
(`qa/.scratch/screen/{shape,relations,steady}/`) when run alone.

**In CI.** The "Screen checks (data)" job in `.github/workflows/screen-data.yml`
runs on a pull request that changes `qa/screen/**`, the build (`scripts/**`,
`public/js/sheets/**`, `package.json`), or the workflow. Built data is not in git,
so it first builds `public/data` from RTD's sources. It writes the pin score, the
new faults and the gone faults to the job summary and uploads `findings.json`.
A change that touches only some families' files runs only those; one that touches none builds and runs nothing
(`qa/screen/data-scope.mjs`). A full run is 16 to 21 minutes (10 to 15 to build the data, 6 to check). It fails only if a
check crashes or a data pin is missed or raised. A fault the
map has never fails it: new faults can come from RTD's feed changing as well as
from the change under review, so they are for a person to read.

**The weekly round** (`qa/round/round.mjs`) runs the data checks on the live
site's data after its other checks and adds their summary and pin score to the
round's information line. A failure of that step is reported and never stops
the rest of the round.

## The nightly screen run and its findings list

Every night a timer on the server starts a Mac job (`qa/screen/nightly-job.md`) that runs the screen checks' rules,
with no model, against the live site and its data (`npm run check:nightly`), and commits a small result folder to its
own branch. `qa/screen/findings-list.mjs` reads it into a list kept outside the repository and writes what is new
(at most five groups a night, each complete), the standing list and the changes; the coordinator is sent a message
when something is new. There is no GitHub step. It reports and never gates. An item is one fault group (one kind,
rule and target, wherever it shows), with its worst place, the decision it cites and its picture. A group the baseline
already holds is on the standing list; one not seen for two nights is closed; one the coordinator marks `--quiet` is
never reported again. Evidence for a fix is the next night's run: the group is gone. How it works, how to rerun it and
how to quiet a group: `qa/screen/notes/nightly.md`. The weekly model run's brief: `qa/screen/weekly-job.md`.
