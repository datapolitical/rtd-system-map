# Screen checks: what the rider's screen actually shows

Status: built in stages (started 2026-12-11). This file is the design; "How to run" is at the end. The short account of the suite as it stands, in plain words, is in [docs/evaluation.md](../../docs/evaluation.md), "The screen suite"; the published sources are in [notes/map-evaluation.md](notes/map-evaluation.md).

## Why this exists

On 2026-12-11 a person looking at five phone screenshots of the live map found about thirty
faults in a few minutes: station names with bus lines drawn through them, names under the search
bar and the attribution line, rail lines that stop short of their end badge, wobbly rail linework
at the regional zoom, colours too close to tell apart, stations named while their neighbours are
not, line styles nothing explains. No automated check had reported any of them, because:

- nothing automated measured pixels on the current map (nightly health only proves that
  something is drawn and nothing errors);
- the geometry detectors in `qa/drawn` model the Classic renderer, not the current one;
- the weekly model review looked at about six places at 1x and was told to skip controls,
  basemap names and anything it could not see clearly;
- most rules in `qa/rules/` had never been run against the current map.

The screen checks close that gap. They judge the map by the screen, in a real browser, at phone
size, and they are scored against the faults people have actually found.

## Principles

1. **The screen is the truth.** A fault is something visible on a phone. Build-time boxes and
   models may be used to choose where to look and to explain a finding, never to clear one.
2. **Stages with a file between them.** Browser work produces a *record* (JSON) per view; every
   detector is a pure function from records to findings, runs in plain Node, and is unit-tested
   on saved records. No detector needs a browser.
3. **Scored against real faults.** `pins.json` holds faults people found, each tied to a view and
   the detector expected to catch it. `score.mjs` reports recall by kind with denominators,
   planted-fault recall, and false alarms on triaged controls. A detector that reports nothing at
   a pinned fault is broken (CLAUDE.md, "Checks"). Thresholds are never loosened to pass a build.
4. **Systematic coverage.** Views come from a grid over the whole district, at the bottom, middle
   and top of every drawing's zoom band (faults concentrate at the top of a band, where a drawing
   is stretched furthest), in both themes, plus every place a pin or a cheap pre-check points at.
5. **Rules first, then a model.** Deterministic checks are cheap, repeatable and exact about
   where. A vision model then reviews high-resolution captures for what rules cannot express
   (does this read as streets? is this state clear? is anything unexplained?). Every model
   finding is checked against the record and a crop before a person sees it.
6. **Evidence with every finding:** a crop, a link that opens the live map at that camera, the
   rule id, and the measured number.
7. **Report first.** Nothing here blocks a merge until its false-alarm rate is known.

## Stages

```
grid.mjs      which views (camera, theme, viewport) and why
capture.mjs   browser: screenshots + what MapLibre and the page say is on screen
measure.mjs   pixels -> numbers, one record.json per view
detect/*.mjs  record(s) -> findings
collect.mjs   de-duplicate across views, whole-run checks, new / still / gone since last run
look/         vision-model review and its verification pass
report.mjs    report.html, findings.json, review-page manifest
score.mjs     recall on pins and plants, false alarms on controls
run.mjs       ties the stages together (npm run check:screen)
data-checks.mjs  the families that need no browser, together (npm run check:screen:data)
```

### The families that need no browser (`data-checks.mjs`)

Five families read `public/data` and RTD's feed and need no browser: `truth.mjs` (the network against the feed),
`detect/colour-close.mjs` (colour distance between lines), `shape.mjs`, `relations.mjs` and `steady.mjs` (steady
presence, steady style, contrast against the ground, route colour against the feed, doubt about the feed itself).
`data-checks.mjs` runs them one at a time, each in its own process (so peak memory is the largest family's, shape,
about 2 GB), writes one `findings.json` (with `family`, severity from each family's config), a `summary.json`
(counts by family, kind, drawing and severity; time and peak memory of each family), and scores the run against
`pins-data.json`. A family that throws or dies is `failed` in the summary and the rest still run.

- `pins-data.json`: known faults the checks must keep finding, each with where it came from; some say "not here"
  (a fault raised there is a miss of the checker); two are planted into the real data and must be found there and not
  on the clean data. Score: found, missed, raised, not run.
- `decision-kinds.mjs`: one row per finding kind with the decision-log entries it was squared against (stage 5, `notes/decisions.md`); a kind with no row fails `stage5.test.mjs`, and a kind where the map breaks a decision gets the citation added to its text.
- `baseline-data.json`: the keys of today's faults (notes left out). `--against baseline` lists faults that are new and
  faults that are gone; `--update-baseline` rewrites it. A key is `family|kind|drawing|theme|target`.
- CI: `.github/workflows/screen-data.yml` runs it on a pull request that changes `qa/screen/**` or the build, and writes the
  pin score and the new and gone faults to the job summary. The weekly round (`qa/round/round.mjs`) adds the same summary.
- A kind is a fault only after its findings were judged one by one and at least 70% were real, with at least 10 judged (or every finding, at least 6, when a run raises fewer): the minimum-evidence rule in `lib/triage.mjs`. Each capped kind's record (`lib/*-config.mjs`, `triage`) states its sample, rate and disposition; the nightly findings list prints the rate beside each kind's count.

### Views (`grid.mjs`)

- Viewport: 402 x 874 CSS px at device pixel ratio 3 (`phone`), and the same width at the height
  Safari leaves with its bars showing (`phone-bars`, about 700; fit it from a real phone capture).
- Zooms: for each drawing band `[lo, hi)` from `window.sheetsZooms`: `lo`, the middle, and
  `hi - 0.05`. Read the bands from the page; never hardcode them.
- Places: the district is tiled into overlapping screen cells (a fifth of the screen) at each
  band's three zooms. The per-theme budget is shared across drawings by water filling, so a small
  drawing is covered whole and a large one takes a sample. Within a drawing and zoom, views go by
  stated priority: every pin (at its own camera), then the pre-check's worst cells, then cells
  holding a station or a terminal/rail end, then a seeded sample of the rest. Half of what the
  priorities leave is kept for the seeded sample, so a rotating seed accumulates coverage instead
  of re-measuring the same stations.
- App-chosen views are checked separately and held to a stricter standard, because the app
  picked the framing: the opening view, the whole-district fit button, and the view after
  choosing a search result or a route.
- Sets: `pins` (the pinned views), `smoke` (about a dozen, for a branch preview), `grid` (the
  weekly sweep), `around` (one place, all zooms, for a change in one area).

### Coverage (`coverage.mjs`)

Every run writes `<out>/coverage.json`: one record per drawing and theme (unmeasured drawings
included) with the seed, the share of that drawing's lattice cells, stations, labels (the
lettering plan's stops, plus what the views drew) and pins actually measured, the cells measured
this run, and the cells never yet measured. Earlier records are read from
`--coverage-history` (default `qa/.scratch/screen/coverage-history`, one JSON per run) and the
current one is written there too; `mergeCoverage()` adds any number of seeds up (measured cells,
stations and pins are unions), so cumulative coverage is computable from the records alone. A pin
at its own camera counts in the pin share, not the cell share. The summary also prints
measured-vs-drawn denominators per label, mark and line kind (`scopeFromRecords`); those totals are
what the captured views drew, never the whole network.

### Capture (`capture.mjs`)

Per theme, one page: service workers blocked, analytics stubbed (`qa/lib/analytics.mjs`), live
off. Wait for `window.sheetsReady`, for `#poster` to leave the DOM, and for the settled test in
`qa/checks/sheets-fixture.mjs`. Set the camera with the page's own address fragment
(`#zoom/lat/lon`) and wait until the camera matches, tiles are loaded and
`window.sheetsDrawing` is the drawing the zoom calls for (the handoff can lag the camera).

Per view, take:

1. `rider.png`: the page as the rider sees it, controls included.
2. `A`: the map alone (controls hidden with injected CSS; nothing else changed).
3. `B`: as A with every text and icon of the label classes made transparent, by paint
   properties only (`text-opacity`, `icon-opacity`); never `visibility` or `setStyle`, which
   would rerun placement.
4. `C`: the labels alone on black: every other layer transparent, halos off, each label class
   (or each label) in its own flat colour so a pixel says which label it belongs to.

and read from the page:

- the camera (requested and actual), the drawing, `devicePixelRatio`, the engine and GL renderer;
- every visible control: selector, accessible name, box, whether its background is opaque;
- for each network layer, `queryRenderedFeatures` in the viewport: properties and geometry
  projected to screen px (station names with `text`, `nid`, `anchor`, `offset`, `bx`; station
  bars; letters; pointers; rail and bus lines as polylines with route, class, colour and the
  line width in px at this zoom);
- once per run and theme: the full style JSON.

The method must prove itself on every view: the label mask from C has to agree with the
difference between A and B. Where they disagree for a label, mark that label `stable: false`
and leave it out of findings; count them in the run summary.

### Measure (`measure.mjs`)

For every label (station and end names, rail letters and badges, bus route numbers, street,
place and landmark names) compute from the pixels:

- `box`: the glyph bounding box in CSS px, and `px`, the glyph pixel count;
- `covered`: the share of its glyph pixels where the label's ink did not land in A (A equals B
  there: something is drawn over the text);
- `faint`: of the glyph pixels that did land, the share whose contrast against the pixels
  immediately around the glyph in A (the halo counts) is below 3:1;
- `ink` = 1 - covered - faint: how much of the name a rider can read;
- `under`: for each control, the share of the box it covers;
- `cut`: which screen edge the glyph mask touches, if any;
- for a station name: the distance from its box to its own station mark, and the nearest
  other station's mark and distance.

Station marks, letter discs and badges get `ink` the same way. The record keeps these numbers
and the geometry, not the images; only `rider.png` is kept (for crops and the model).

`record.json` (version 1):

```
{ id, set, why, theme, viewport, size:{w,h,dpr},
  camera:{requested:{zoom,lat,lon}, actual:{zoom,lat,lon}}, drawing,
  controls:[{sel, name, box:[x,y,w,h], opaque}],
  labels:[{key, cls, layer, text, id, nid, lines|routes, minor, end, hub,
           anchor:[x,y], box:[x,y,w,h], px, ink, covered, faint,
           under:[{sel, share}], cut, mark:{id, d, other:{id, d}}, stable}],
  marks:[{key, cls, id, lines, box, ink}],
  lines:[{key, cls, routes, color, width, px:[[x,y],...]}] }
```

### Detectors (`detect/`)

Each has an id, the rule it enforces (ids from `qa/rules/literature.md`; UI-* and TR-* are new
here), a severity from the rider's point of view, and thresholds held in one table with the
reason for each. Initial thresholds are starting points to be calibrated on pins and controls.

| id | rule | fires when |
|---|---|---|
| `label-covered` | LB-02, LB-10, BG-02 | `covered` of a label is 0.10 or more |
| `label-faint` | LB-11 | `faint` is 0.25 or more |
| `label-under-control` | UI-01 | a control covers 0.10 or more of a network label's box |
| `label-cut` | UI-02 | a label is cut by the screen edge (a finding on app-chosen views; a count elsewhere) |
| `label-far` | LB-03 | a name is nearer another station's mark than its own, or further from its own than the drawing's reach |
| `label-overlap` | LB-01 | two network labels' glyph boxes overlap |
| `label-jump` | ZM-01 | a name's offset from its anchor changes by more than 60 px between neighbouring zooms (at most 0.15 apart) at one camera |
| `name-missing` | station identity | a station mark is in clear view and no name for it is on screen, in a drawing that names stations |
| `names-uneven` | LB-09, consistency | along one rail line in view, named and unnamed stations alternate |
| `mark-covered` | ST, KD-02 | a station mark, rail letter or badge has `ink` below 0.85 |
| `end-detached` | section 5 | a rail line's drawn end is more than a few px from its end badge or end name |
| `line-wobble` | section 1 | turning per 100 px along a rail line exceeds what the route's real shape has at that scale |
| `line-gap` | PL continuity | consecutive pieces of one rail line leave a visible gap, or a line stops short of its terminal mark |
| `colour-close` | KD-05, KD-07 | two lines that run side by side or meet at a station differ by too little, in normal vision or a colour-vision-deficiency simulation, in either theme |
| `chrome-faint` | UI-03 | text in a control without an opaque background has contrast below 4.5:1 against the map behind it |
| `chrome-covers` | UI-04 | on an app-chosen view, controls cover rail linework, a station or a line end |
| `truth-rail` | TR-01 | the rail lines, their station order or their end stations differ from RTD's GTFS, read independently of the build |

`names-uneven`, `label-cut` and `label-far` report judgment calls; Chris's Fix or Leave on the
class is remembered.

Pre-check (`plan.mjs`, no browser): from the built sheets and the lettering plan, every label
stop's build box (its room at its angle about its anchor) against that sheet's line strokes at the
stop's own zoom, bucketed in 128 px squares. It covers every label in the district and proposes
candidate cells worst first; `grid.mjs` promotes the worst three per drawing and zoom. A street
name is examined but never proposed (it follows its own street by design). It is not scored
against the screen yet: it only proposes views, and never clears a finding.

### Collect

One finding per fault: the same label at several overlapping views or in both themes is one
finding with the worst instance and a count. Keys are stable (`kind|drawing|target`) so runs
can be compared: new, still there, gone. The doc also carries `scope`: measured vs drawn per label,
mark and line kind over this run's records, with `wholeNetwork: false` and a note that it is a
sample. Run summary: labels measured, share of each drawing's station names measured, unstable
labels, errors.

### Look (`look/`)

- `sweep`: a vision model reads `rider.png` at full resolution in tiles (never a 1x downscale)
  for a sample of views, with the record's list of what is on screen, and returns findings with
  a box. The prompt covers controls, basemap names, colour, hierarchy, consistency and whether
  each line style is explained.
- `verify`: each model finding is checked: a crop of its box goes back to a model that has not
  seen the claim's reasoning ("is this visible here: yes, no, cannot tell"), and the record must
  hold something at that place. Unverified findings are dropped and counted.
- `critique`: once a week, the standard views as one set, an open review: what works, what does
  not, the biggest fixes.
- The model for each step is chosen by measurement on the pins and controls (recall, false
  alarms, cost), recorded in `look/models.md`, and re-measured when the prompt changes.

### Report and review

`report.html` (one file, phone-friendly): counts by kind, new first; each finding with its crop,
the isolated label, the number, the rule and a link to the live camera. The weekly round posts
one review item per kind (examples and a count) with Fix and Leave; Fix files an issue, Leave is
remembered. A run that captured nothing is an error and an alert, never an empty report.

### Scoring (`pins.json`, `plant.mjs`, `score.mjs`)

- A pin: `{id, found, by, kind, drawing, view:{zoom,lat,lon,theme,viewport}, target, status,
  note}`; status is `open`, `fixed`, `by-design` or `not-a-fault` (a control).
- Plants, made in the browser at capture time: a line drawn across a clean label, a fixed box
  placed over a label, a camera chosen to cut a label, one rail colour moved next to another.
  Plants at record level for the rest.
- `score.mjs` prints recall by kind with denominators, default scan and pointed scan separately,
  and false alarms on controls; `baseline.json` is a ratchet for CI, run on saved records.

### Live and Go: the marks the screen suite never sees (`live.mjs`)

The capture opens the map with Live off, so no detector above ever sees a vehicle or an alert. `live.mjs` opens the
same page with Live (or Go) on, against REAL data (the local relay, whose feed is RTD's own), and judges by pixels:

- `live-vehicle-off`: a reported vehicle's body ink is not at its reported position (or is missing);
- `live-vehicle-extra`: live ink that no reported vehicle or alert explains;
- `live-heading-off`: a drawn pointer's ink points away from the bearing the page drew it with;
- `live-alert-off`: an alert badge's ink is not at its anchor plus the offset the page chose (judged at z14+, where
  the badge is at its size cap, so the offset is exact);
- `live-dominates`: a station or place name's glyphs mostly under alert ink, or too much of the screen inked.

The passes are paint-only, like the rest of the suite: `L` keeps Live's own marks on black (`keep` picks vehicle
bodies, pointers or alert badges), `C` keeps the labels. Nothing is moved to judge it. Every position is the
relay's own: the run waits until the page has drawn exactly the relay's last snapshot, then freezes the feed
(context offline) so nothing changes under a measurement. Plants (a vehicle moved or hidden, an alert moved) prove
each detector catches one; the clean view must raise none. `--pin` runs a Live-on pin from `pins.json`'s `livePins`
(the 524 next-stop arrow case, pinned at its camera and theme).

```
npm run check:screen:live -- --url URL                 # Live at 3 zooms x 2 themes, Go x 2 themes
npm run check:screen:live -- --url URL --plants        # the clean view, then each planted fault
npm run check:screen:live -- --url URL --pin 524       # one live pin, at its camera and theme
```

Output under `qa/.scratch/screen/live`: per view `rider.png`, `L.png`, `P.png`, `Z.png`, `C.png`, `record.json`,
and the planted runs' pictures; `summary.json` holds the findings and each plant's before/after distance.
Thresholds live in `LIVE_T` (live.mjs), each with the reason it has its value.

## Where it runs

- Real-browser captures run on the Mac through the Mac job queue (WebKit and Chromium with a
  real GPU). mini's Chromium with software GL is a fallback for a handful of views only.
- Detectors, scoring and the report run anywhere Node runs; CI runs the unit tests and the
  score on saved records.

## How to run

Built: `grid.mjs` (sets `pins`, `smoke`, `grid`, `around`, `picks`, `sweep`, and the `plants` views from `plant.mjs`), `plan.mjs` (the no-browser pre-check), `coverage.mjs` (coverage records and their merge), `capture.mjs`,
`pixels.mjs`, `measure.mjs`, `detect/*.mjs` with every threshold in `config.mjs`, `collect.mjs`, `plant.mjs`, `score.mjs`,
`sheet.mjs` (contact sheets for judging false alarms), `sweep-table.mjs`, `fixtures.mjs`, `run.mjs`, `pins.json`.
Stage 3 added: the rail pass `R`, `lines.mjs` (centreline, width, wobble, gaps, ends, marks' distance to their line, bus-number angle and
count), `detect/lines.mjs` (`end-detached`, `line-wobble`, `line-gap`, `mark-covered`, `mark-off-line`, `number-rotated`,
`number-sparse`), line and mark plants, the five phone screenshots as views `shot-1` to `shot-5`, `--arrive link|move` and
`arrival.mjs`, `wobble-sheet.mjs`. Stages 4 to 6 added the no-browser families (`truth`, `colour`, `shape`, `relations`, `steady`) and `data-checks.mjs`, which runs them
together. Stage 4: `look/` (model reading test, audit), `report.mjs` (report.html, review.json). Stage 4c: two run modes. `npm run check:screen` is rules only and makes zero model calls
(every kind a model was to raise has a rule where one can be written: `look/models.md`, "Rules before models").
`npm run check:screen:weekly` adds the model step (`look/weekly.mjs`: one critique over the five standard views in both
themes, and journey questions with known answers), on the one model named in `config.mjs` `look.model` (Muse Ember 1.1 free, the owner's choice) through OpenCode
(`look/model.mjs`), batched, a model fault counting only when a second call agrees. The report's head shows the calls,
tokens and cost of the run.
Numbers and judgments: stage 2 `notes/detect-run.md`, stage 3 `notes/lines-run.md`.

```
npm run dev                       # serves this checkout on $PORT (needs PORT, LIVE_PORT)
npm run check:screen -- --url http://127.0.0.1:$PORT --set grid --theme both      # capture, measure, detect, collect, score
npm run check:screen -- --url URL --set around --place "Union Station"            # or --place "39.75,-105.0"
npm run check:screen -- --url URL --set picks --seed 2026-W50                    # what the page frames after a search
npm run check:screen -- --url URL --set plants                                    # planted faults and the clean view; scored
npm run check:screen -- --from RUN_DIR --set pins [--previous OLD/findings.json] # detect, collect, score on saved records
node qa/screen/sheet.mjs RUN_DIR OUT_DIR --n 25                                   # judging sheets
node --test test/screen-*.test.mjs                                                # unit tests and the saved-record test (no browser)
npm run check:screen:data [-- --only truth,colour] [--against baseline | --update-baseline] [--out DIR]  # the no-browser families, one list, the data pins
npm run check:screen -- --url URL --set smoke --theme dark --arrive link --out A  # load every view's address fresh (default: --arrive move)
node qa/screen/arrival.mjs MOVE_RUN LINK_RUN OUT                                  # arrival-differs: what is drawn one way and not the other
node qa/screen/wobble-sheet.mjs OUT.jpg RUN_DIR...                                # worst ten and best ten rail lines for wobble
```

Flags: `--url` (required unless `--from`), `--set pins|smoke|grid|around|picks|sweep|plants`, `--theme dark|light|both`
(pins: each pin's own unless given), `--viewport phone|phone-bars` (default for the new sets: `phone-bars`), `--seed` (grid
sample and picks; default the ISO week), `--budget N` (grid views per theme, default 350), `--place`, `--engine chromium|webkit`,
`--arrive link|move`, `--only`, `--keep`, `--software`, `--out DIR`, `--previous FILE`, `--pins DIR` (score pins from another run), `--strict`
(score exits nonzero on a miss), `--no-analyse`. Output: `<out>/<theme>/<view>/{rider.png,map.jpg,record.json}`, `findings.json`,
`crops/`, `score.json`, `summary.json`.

### Run on GitHub instead of the Mac

`.github/workflows/screen-browser.yml` runs `check:screen` on GitHub's free hosted runners (Linux or macOS, chromium or
webkit). A builder on mini starts it for its pushed branch; nothing runs on mini. Notes on how it compares with the Mac:
[notes/actions-vs-mac.md](notes/actions-vs-mac.md).

```
gh workflow run screen-browser.yml --ref BRANCH -f url=https://map.chrisfnicholson.com -f set=pins -f engine=webkit -f theme=light -f os=macos-latest
gh run list --workflow screen-browser.yml --branch BRANCH --limit 1 --json databaseId,status   # the run id
gh run watch ID --exit-status          # run in the background; the notice comes back, don't poll
gh run download ID -n screen-browser-ID-macos-latest-webkit-light -D qa/.scratch/screen/gh-ID
```

Inputs: `url`, `set` (pins, smoke, grid, around, picks, sweep, plants), `engine` (chromium|webkit), `theme`
(light|dark|both), `os` (ubuntu-24.04|macos-latest). Defaults are macos-latest + webkit, which matches the Mac label for label; Linux (`-f os=ubuntu-24.04 -f engine=chromium`) draws in software, so its pixel numbers differ from the Mac's. The artifact name is `screen-browser-<run id>-<os>-<engine>-<theme>`.
`workflow_dispatch` works only for a workflow file that is on `main`; a pull request that edits the file runs it itself.
It reports and fails only if the checks crash.

Passes (all by paint properties only; placement is never rerun): `A` map without controls; `B` labels' text and icons
transparent; `T` label text transparent, icons kept; `C` labels alone on black, one flat colour per class; `K` labels alone on
black in their own colours; `I` icons alone on black; `R` rail lines alone on black, one flat colour per route (the rail layers' own
widths and offsets, every other layer off). The page's `phone-bars` is 402 x 654 css px, the size of the reviewer's phone. See `notes/first-run.md` for how `covered` and `ink` are computed and
`notes/detect-run.md` for `hidden`, `overlaps`, `coveredBy` and the control text numbers.
