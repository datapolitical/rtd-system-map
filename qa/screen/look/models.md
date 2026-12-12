# Which model for which step, and which steps need no model

Stage 4c. The routine run (`npm run check:screen`) makes **zero model calls**. The weekly run (`npm run check:screen:weekly`) adds the few
steps a rule cannot do, on one model through OpenCode (`look/model.mjs`), named once in `config.mjs` (`look.model`). No premium-family
model is ever used: `opencodeCommand` refuses such a name. Only the map's own captures are sent.

## Measured on the chosen model

(Numbers from the Mac run of stage 4c, added below under "Muse measured".)

Earlier results to compare with (stage 4b, an earlier picture-reading model, 1x crops of the rider's screen, ten per call;
`notes/look-b.md`, `notes/look/rider-1x-rows.json`): clean controls read exactly 21 of 30; the four pinned names: Eastlake one digit off,
the other three exact; spread over `coveredPx` as in the table of `notes/look-b.md`. The 3x arm read all four pinned names exactly.
Audit (`notes/look/audit-b-answers.json`, one finding per call): per-kind shares of true, false and cannot-tell in `notes/look/audit-rates.json`.
The stored runs kept no per-label keys or pictures, so agreement with them is by rate, not by label.

## Rules before models: every kind a model step raised or was planned to raise

| model step or planned question | kind | a rule catches it? | where |
| --- | --- | --- | --- |
| reading test: the label's real text still readable | `label-covered` level `lost` vs `struck` | **Partly.** The measured share of the label covered (`coveredPx`, `covered`) sets `struck` and `lost` (`config.mjs`, `lost` and `struck` thresholds). The model only downgrades `lost` to `struck` when it reads the name exactly; no routine path calls the model, so the rule's level stands | `detect/label-covered.mjs`; model read only in `--weekly` |
| audit: is each finding's sentence true of the picture | every kind | **No model needed in a run.** The audit measured how often each kind is real; that rate caps the kind's severity (`config.severity`), a table, not a per-run step | `look/audit.mjs` (calibration, not a run step) |
| sweep 1: a line style, colour or symbol left unexplained | `key-mismatch` | **Yes, for what the page has.** The page's one key (stop letters, routes) is compared with what is drawn; the page has no key for line styles, which is the finding a rule can state without a model: every distinct line class or mark class drawn on screen that no key names. Not written as a new rule: it would fire on every view until the page gets a key | `phone/key.mjs` |
| sweep 2: something reads as something it is not (transit lines like streets) | `colour-close`, `colour-ground`, `truth-colour` | **Yes, partly:** colour closeness of rail to street and ground, and truth against the feed's colours. Whether a style "looks like" a street beyond colour and width is a judgement, left to the weekly critique | `detect/colour-*.mjs`, `detect/truth-colour.mjs` |
| sweep 3: can a rider tell what each control does and its state | `target-small`, **new** `control-unnamed` | **Yes.** Size and spacing of every target (WCAG 2.5.8) and, new in this stage, a control with no name and no text (WCAG 4.1.2). The state of a control (on or off) is not measured | `phone/targets.mjs`, `detect/controls.mjs` |
| sweep 4: what draws the eye, is any area too dense | `clutter`, `clutter-jump` | **Yes** for density (subband entropy per view and the jump at a hand-over). What draws the eye first is not measured | `phone/clutter.mjs` |
| sweep 5: do controls sit where a thumb needs to move the map | `chrome-covers`, **new** `thumb-reach` | **Yes.** Share of the screen the controls cover and whether they sit over its middle third; new: a control centred in the top quarter (a low one-handed thumb does not reach it). Both notes: a rule of thumb, not a rated standard | `detect/chrome.mjs`, `detect/controls.mjs` |
| sweep 6: anything else a designer would mark | none | **No.** This is the weekly critique's job | `look/weekly.mjs` |
| critique (weekly): what works, what does not, the biggest fixes | none | **No.** A model, once a week, five standard views in both themes; a fix counts only when a second call, which sees the one view and the bare claim, confirms it | `look/weekly.mjs` |
| trace 1: which lines stop at a station | `trace-wrong` | **No for the picture, yes for the data.** That the data lists the right lines at the station is checked without a model (`transfer-false`, the truth checks); whether the picture lets a rider read them off is the question, and only a reader answers it | weekly |
| trace 2: the next station along a line | `trace-wrong` | **Same.** The order of stops is checked by the shape and relation checks; reading it off the picture is the weekly step | weekly |
| trace 3: ride without changing, or where to change | `trace-wrong` | **Same** (`relation-crossing`, `transfer-false` for the data side) | weekly |
| trace 4: bus route numbers along a street | `trace-wrong` | **Not built.** No question is made for bus views yet; the record's bus features give the truth when it is | not built |

What stays for a model, then: the weekly critique and the journey questions with known answers (trace). A model fault counts only when a
second call agrees; `trace-wrong` only when the second call gives the same wrong answer.

Rules added in this stage: `control-unnamed` and `thumb-reach` (`detect/controls.mjs`, both notes; threshold `config.controls.reachTop`).
