# Recall: how much of what is wrong the checks catch

**Scope: historical Classic fixtures only.** A green run means no detection
regression from `baseline.json`, including its known misses. It does not
establish acceptance of the current sheets or smooth-zoom trial. Each run also
writes `coverage.json` and `coverage.md` with known/planted totals, per-kind
default/targeted detection and explicitly unmeasured precision. CI publishes
that table in its job summary. Unexplained findings have not been classified
as real faults or false alarms. Current evaluation is described in
[docs/evaluation.md](../../docs/evaluation.md).

A check that finds nothing has two explanations: the map is right, or the
check is blind. The report (`npm run check:map`) cannot tell them apart. This
folder can: it scores the same checks against faults we know are there.

```sh
npm run check:recall                         # score; fail if worse than baseline.json
npm run check:recall -- --update-baseline    # after a detector gets better
```

It prints, for each frozen build, which known faults the checks caught and
how many planted faults of each kind they caught, and writes
`qa/recall/out/recall.json` and `recall.txt`.

## What it scores against

**Finds** (`finds.json`): faults a person saw, pinned to the ground. Each has
the words it was reported in, the build it was seen on, the zoom and theme,
the points on the ground, a radius in px, and `caught_by`: the finding kinds
that count as catching it. A kind no detector reports yet (`hook`,
`overshoot`, `terminal-shape`, ...) still goes in `caught_by`, so the score
shows what is not covered instead of leaving it out. `latest` says what the
fault looks like on the newest frozen build.

**Unscored finds.** A find is scored only on a frozen fixture whose commit
it was seen on. A find seen on no frozen fixture carries `unscored`: the
stated reason it cannot be scored, and `test/recall.test.mjs` fails if one
lacks it or if a scored find carries one (#593). As of 2026-12-14 there are
32: 15 picked-route faults on the retired Classic sheets (the model opens a
build with no selection state and no detector emits pick kinds), 3
route-off-shape faults (#117; no detector emits the kind, and the seen
builds' preview deployments were never recorded — a branch preview serves
only its latest, already-fixed build, so the seen build cannot be
recovered), 5 interaction or motion faults the settled-frame harness cannot
replay (pan churn, the first-load jump, lost taps caught by
`qa/checks/steps.spec.mjs`, the #304 pinch flash), 7 cross-zoom candidates
(confirmed and scored by the `qa/cross-zoom` controls instead; their
`seen_on` is a drawing fingerprint, not a commit, so no fixture can be
frozen from it), and 2 current-map Live faults, outside this suite's frozen
Classic scope.

`pins.mjs` writes `finds.json`. Each pin keeps the capture view and the
picture pixels it was read from, so anyone can open the same view and check
it. To add a find:

1. Freeze the build it was seen on, if it is not already (below).
2. `node qa/recall/capture.mjs --url <preview> --view z/lat/lon --theme dark --out qa/.scratch/recall/x.png --grid`
   (the current sheet map; a Classic-only server is refused)
3. Read the fault's pixels off the grid; add a pin to `pins.mjs`; run `node qa/recall/pins.mjs`.

**Planted faults** (`plant.mjs`): the newest frozen build's own data, broken
on purpose at places picked by a seeded walk, five of each kind, the way real
faults break it, and only in features the page draws at z16 or z17 (a fault
in a feature no layer draws is not a fault anyone can see). Each kind has its
own random stream and its own spacing (1.2 km between its plants, 400 m from
any find), so changing how one kind is planted never moves another. A rail
line is carried past its end only at a real terminus, with a station of the
line within 150 m. A tick is a 6 m stub of one route square off a straight
bus street at a vertex, no stop within 40 m and no station, park-and-ride or
hall within 100 m. The kinds: a 20 m cut in a bus street or a
rail line, an 80 m stretch moved 5 m sideways, a stray 6 m piece, a rail end
carried past its station, a hook at a route end, a tick off a street, a street pulled off its
street, a part-time stretch moved off its line, a stop moved away from its
lines, a station drawn twice, a terminal outline that crosses itself. Each
kind lists the finding kinds that catch it. A finding counts for a planted
fault only if the unplanted build does not already have it there.

Label faults are not planted yet: moving a station beside another does not
make a fault by itself (MapLibre tries every anchor and usually places both
names), so a label plant needs the placement replay to know its name really
lands on a line or is hidden. That comes with the label work (#47).

A fixture's `plant_avoid` list freezes the find IDs used to keep its planted
faults clear of known faults when its baseline was made. Adding pins from a
newer build must not move the older fixture's planted targets. All finds are
still scored on the builds where they were seen; removing a frozen exclusion
is an error. A new fixture freezes the current find IDs with its first score.

## Two numbers for each

- **caught by the report**: by `qa/checks/run.mjs` as `check:map` runs it,
  at its own places and zooms.
- **when pointed there**: the same checks, also run at the fault's place.

A fault caught only when pointed there means the detector works but the
report never looks there: label, mark and street checks run at 22 places,
not the whole district. A fault caught by neither means the detector is
blind to it.

## Frozen builds (`fixtures/`)

A build cannot be repeated: `scripts/build-data.mjs` reads RTD's ArcGIS layers
and OpenStreetMap live. So a fixture is the deployed output itself, taken
from the commit's Cloudflare Pages preview:

```sh
node qa/recall/snapshot.mjs --url https://<id>.rtd-system-map.pages.dev --commit <sha> --out qa/recall/fixtures/<sha7>
```

It holds the page's code (checked against git at the commit), the build's
data, the glyph ranges the labels use, the basemap's TileJSON and the tiles
read so far. The model opens it with `root: <dir>`.

| Fixture | Why |
|---|---|
| `0fe749b` | The build Chris looked at on 2026-11-08 when he listed the faults in #42 (the `union-building` preview until 74d93c6 landed at 18:11). |
| `74d93c6` | The next `union-building` build. |
| `430ea4a` | The newest `evaluator` build when this was made; faults are planted in it (`plant_on` in `fixtures.json`). |
| `e2bae25` | The stations build Chris reviewed on 2026-11-11, when he found seven faults no check had a rule for (#103). |
| `3e38acb` | The live build later that evening: five of the seven fixed, the two bus-under-rail finds still on it. |

Fixtures are not in git: at 7 to 17 MB each (the tiles they read included)
they would make every clone of a 5 MB repository several times larger. They
are tarballs on the `checks-fixtures` release, listed with their sha256 in
`fixtures.json`; `recall.mjs` downloads and checks one when
`qa/recall/fixtures/<id>` (ignored by git) is missing. `RECALL_FIXTURES_BASE` points it at a mirror
of the release instead. To add one: snapshot
it, run `check:recall` once so the tiles it needs are cached in it, pack it
reproducibly, upload it to the release, and add it to `fixtures.json`:

```sh
tar --sort=name --mtime='2026-11-10 00:00Z' --owner=0 --group=0 --numeric-owner \
  -cf - -C qa/recall/fixtures <sha7> | gzip -n -9 > <sha7>.tar.gz
gh release upload checks-fixtures <sha7>.tar.gz
```

## The stability tier

The geometric plants above cannot express a fault that only exists while the
page is in use: a name flickering during a zoom, a view drawn one way after a
pan and another way from a link, a lost tap, a drawing flash. `stability.mjs`
scores those kinds without a browser, on records written in the shape a real
run saves:

| Kind | Detector | What the induced record breaks | Recorded in a real run by |
|---|---|---|---|
| `flicker` | `qa/screen/phone/flicker.mjs` | a name shown, gone and shown again within one zoom while its place is on screen | `qa/screen/phone/drive.mjs` |
| `arrival-differs` | `qa/screen/arrival.mjs` | a label or mark drawn after moving the camera and not from the view's address | `qa/screen/arrival.mjs` |
| `label-pan` | `labelPan` (here) | a label that flips, changes words or vanishes after a 100 px pan | `qa/labels.mjs` |
| `drawing-gap` | `drawingGaps` (here) | ground drawn with no transit at all while the camera crosses drawings; a run of three is a stall | `qa/checks/zoom-handoff.spec.mjs` (`frames.json`) |
| `lost-tap` | `lostTaps` (here) | a tap during a zoom that asks for the same step as the tap before it | `qa/checks/steps.spec.mjs` |

Each kind has an induced record and a clean control. A kind passes only when
the detector finds the induced fault and raises nothing on the clean control.
The `flicker`, `arrival-differs`, `label-pan` and `drawing-gap` records are
saved from real Chromium runs at a 402 × 654 phone viewport
(`stability/record-probes.mjs`; the JSON says the commit and the data build):
Alameda zoom 14.0–14.9 with its name hidden at 14.4 (flicker), Alameda zoom 14
moved to vs linked with a label hidden in the link run (arrival-differs),
Alameda zoom 15 panned 100 px with a label hidden after it (label-pan), and
Alameda zoom 14.0–15.0 with every rail and bus line hidden at 14.5–14.7
(drawing-gap, a three-frame stall). To record them again: serve `public/` with
`node qa/perf/serve.mjs public 8788`, then run
`node qa/recall/stability/record-probes.mjs http://127.0.0.1:8788` (`ONLY=` a
kind to record one). The `lost-tap` clean probe is a real recorded burst of
three quick taps (`stability/lost-tap-probe.json`, recorded 2026-12-14 on
6278b13); the induced record replays the pre-fix page, which asked for the same
step on every tap. The summary prints induced faults caught / kinds and clean
controls that raised / controls with denominators, and the stability finds in
`finds.json` (`label-pan`, `lost-tap` ×2,
`drawing-gap`) as must-find pins, each reproduced by its kind's induced record.
The tier writes `out/stability.json` and a section of `coverage.md`; it never
changes the ratchet.

`interaction-budget` and `label-pan-pixels` are listed unmeasured, not scored,
each with its rider consequence. `qa/perf/interaction.mjs` (the #471 check)
needs a Mac GPU, and on a machine with software GL (SwiftShader) its frame
timings are meaningless (`qa/perf/README.md`); its budgets are not rebuilt or
lowered here. `qa/labels.mjs` compares pixels, while the label-pan proof above
compares records.

## The ratchet

`baseline.json` is the last accepted score. `check:recall` fails when any
find it caught is missed, or any kind of planted fault is caught fewer times,
with the same seed. When a detector gets better, update the baseline in the
same commit. A detector change that lowers the score is a detector that got
blinder, whatever the report's count of findings did.
