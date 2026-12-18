# Which model for which step, and which steps need no model

Stage 4c, extended in 4d. The routine run (`npm run check:screen`) makes **zero model calls**. The weekly run (`npm run check:screen:weekly`) adds the few
steps a rule cannot do, on one model named once in `config.mjs` (`look.model`), through `look/model.mjs`, which picks the engine from the name
(OpenCode by default, the Claude Code command line for a `claude-*` name, Codex for a `gpt-*` name). The weekly step may name any of the three
engines' premium models, but only one listed in `look.premium`; any other premium name is refused, and the routine run never loads the model code.
Only the map's own captures are sent.

## Route change (2026-12-18): Ember retired

The owner's earlier pick, `opencode-go/muse-ember-1.1-free`, was retired by its provider (that route family is gone and `mac-job` now refuses it), so `look.model` had to move. This keeps the owner's choice of a free model and does not overrule it; no paid model is used. `look.model` is now `opencode/deepseek-v4.1-flash-free`, the first free route in mac-job's `config.toml`, and its catalog entry accepts pictures (`input.image: true`). It is not measured yet: the weekly drift check on the frozen answer key is what will show whether it meets the floors (34 of 40 right, 17 of 20 caught). Every measurement below stays as it was made, on the model named in its row.

## Stronger model (4d)

**Astra 6.3 is ready but not switched on (2026-12-12).** `look.premium` lists only `gpt-6.3-astra` and `look.effort` pins its reasoning level (`xhigh`, the level the Mac's Codex config set during the measurement; about 2% of the Codex plan's weekly limit per run), so choosing it is one line: `look.model`. `look.model` stays Ember for now; the owner decides after the evaluation. The table below is the measurement.

**Part 3 measured Opus and part 4 measured Astra 6.3 (below); `look.model` is unchanged (reasons in Part 4).** What parts 1 and 2 found before that
(Astra 6.3 was not reachable then; since Codex 0.177.3 it answers on the account, and part 4 measured it. Astra 6.2 is still not on the account):
Opus (`claude-opus-5-5`, Claude Code engine): the command line on that Mac was not logged in ("Not logged in"), so the first call failed. Astra
(`gpt-6.3-astra`): Codex answered "not supported when using Codex with a ChatGPT account", and the OpenCode fallback `opencode/gpt-6.3-astra`
answered 402 because that provider's balance was empty. OpenCode lists Astra at 8 dollars input and 40 output per million tokens (base tier), so a
weekly run was expected to cost several dollars on that route; that was an estimate from the price list, not a measurement, and the route was not used again.
Model calls made in parts 1 and 2: 0 (of the 120 allowed); Astra spend: 0. The inputs are reproduced and ready: the pins capture gave the same 64-label reading selection (the 4c rows'
keys, text and boxes all matched) and the same 40-finding audit sample (ids and keys identical to `audit-muse-index.json`), so each arm is one
command once a model is reachable (`look/read-rider.mjs run`, `look/audit.mjs run --per-call 10|1`, `npm run check:screen:weekly -- --from ... `).

| model | reading clean / spread / pinned (1x, 10 per call) | audit agreement single vs batched (/40) | journeys (/24) | tokens, cost and plan use per weekly run |
| --- | --- | --- | --- | --- |
| Haiku (stored, stage 4b) | 21/30 clean; pinned 3/4 exact (Eastlake one digit off); spread: see `notes/look-b.md` | not stored by label | not run | not run |
| Muse Ember 1.1 (free, chosen) | 17/30 / 14/30 / 3/4 | 22/40 | 5/24 on the old truths; 22/24 on the corrected questions (part 5, first pass, 2 wrong; second look not completed) | 336,527 tokens (weekly step), cost 0; plan use: free model, none |
| Qwen3.8-max | 26/30 / 21/30 / 4/4 | not measured | not measured (part 5: three attempts timed out at 300 s, call cap reached) | not measured: a full weekly run was not measured (reading only: 54,247 tokens, reported cost 0.43; plan percent not read) |
| Opus (`claude-opus-5-5`) | 25/30 / 14/30 / 0/4 (all four cannot-read, typed "E stlake / 1 4th Ave", "RidgeGate", "De ver Airport", "W eat Ridge / Ward Road") | 28/40 | 13/24 on the corrected questions, 0 trace-wrong | reading 326,700 tokens, $0.73; weekly step 373,196 tokens, $1.01; about $1.73 and 700,000 tokens a run (reading + weekly step); plan percent of the weekly limit: not available (no usage reading on this Mac), tokens only |
| Astra 6.2 (`gpt-6.2-astra`) | not measured (`model_not_in_accessible_catalog`: not on the Codex account) | not measured | not measured | not measured |
| Astra 6.3 (`gpt-6.3-astra`, Codex, default reasoning) | 23/30 / 15/30 / 1/4 (pinned: "E stlake / 1 4th Ave", "RidgeGate P way", "De ver Airport" cannot-read; "Wheat Ridge / Ward Road" exact) | not measured (batched only, by the budget; batched answers 5 true / 8 false / 27 cannot tell; agrees with Opus's batched verdicts on 21 of 40 and its single ones on 21) | 17/24 on the corrected questions, 4 trace-wrong | reading 386,656 tokens; weekly step 737,816 tokens; about 1,124,000 tokens a run; plan use about 1.3% of the weekly limit for the weekly step alone, about 2.0% with the reading arm (estimates, see Part 4) |

## Judging with an answer key (4d, part 5)

**The items and the key were frozen first.** `notes/look/judge-items.json` (id, sentence, crop files; no kind, no source, nothing that reveals the answer),
`judge-key.json` (id to fault true/false, with where each item came from) and the crop pictures in `notes/look/judge-crops/` were built by
`look/judge.mjs build` and committed before the first model call. 40 items: 20 real faults, 20 false claims, shuffled with a fixed seed.
Real: 13 findings that match the owner's pins as `score.mjs` matches them (the pin's kind, its view, its targets), 7 planted faults from `plant.mjs`.
False: a crop of a label measured clean (stable, ink 0.95+, nothing over, under or cut, no finding touching it; a flat bus number for number claims)
with the sentence of a real finding of the same kind and the label's own name swapped in, one false claim per real item's kind. Prompt, schema, crop pairs
and ten per call are the audit's. The scored answer is the audit's `sentence` verdict.

**Results (20 real faults, 20 false claims; "cannot tell" is counted on its own and is never right).**

| model | calls | right | wrong | cannot tell | real faults caught /20 | false claims rejected /20 | tokens (in + out) | cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Ember (`opencode-go/muse-ember-1.1-free`) | 4 | 37 | 3 | 0 | 19 | 18 | 243,188 (156,588 + 86,600) | free |
| Qwen3.8-max | 3 answered of 7 tried (timeouts) | 29 of 30 answered (10 unanswered) | 0 | 1 | 16 of the 17 faults among the 30 answered (of 20: 16) | 13 of the 13 false claims among the 30 answered (of 20: 13) | 39,193 | 0.29 reported |
| Astra 6.3 (`gpt-6.3-astra`, `xhigh`) | 4 | 29 | 2 | 9 | 10 | 19 | 273,426 (267,258 + 6,168) | plan use below |
| Opus (`claude-opus-5-5`) | 4 | 33 | 2 | 5 | 15 | 18 | 380,609 (364,343 + 16,266) | $0.93 |

Qwen did not finish: the last batch of ten (items 31 to 40 in file order) timed out three times at 300 seconds, so Qwen has 30 answered and 10 unanswered
(the 30 answered hold 17 faults and 13 false claims; against all 20 and 20 Qwen has 16 caught and 13 rejected, with the 10 unanswered counted as neither right nor wrong, so its 29 right is out of 40 and not comparable to the others' complete runs).
Qwen's 7 judging invocations plus 3 journey attempts (all timed out) are 10 of its 12 calls; the cap was not hit, but a third journey retry could not
have finished. **Qwen has no journeys score.**

What the numbers say, without a choice: Ember answered every item and was right on 37 of 40 (19 of 20 faults caught, 18 of 20 false claims rejected); Opus and
Astra say "cannot tell" on 5 and 9, which keeps them from being wrong (2 each) but also from being right: Astra catches only 10 of 20 faults and Opus 15, and both reject
18 to 19 false claims. On this key a model that commits wins; the false claims were the easy half for all four (13 to 19 of 20 rejected). The key's limits:
the real side is 13 pin findings and 7 planted ones; 6 of the 13 pin findings are the same pin's rotated bus numbers (p14), and a few real kinds (end-detached,
line-wobble, label-overlap, chrome-faint, 5 items) have no false twin, because there are not enough pin findings of the name kinds; the false claims are
name, bus-number and label-faint sentences with a clean label's name swapped in, so a model that reads the sentence's numbers against the picture does well on them.
A model's score on 40 items moves by 2.5 points per item.

**Journeys, corrected questions (24 per model).** Ember 22/24 (first pass on the capture made in part 5; the 2 wrong are Lincoln (answered "T" only) and one
Union Stn ("A, B, C, E, F, G, N and W"); the second look failed twice with an answer that was not JSON, so trace-wrong is not measured for Ember). Scoring is the
existing `isRight` (a set of the network's own line letters; a letter that is not a line of the network, such as "D", is ignored, so an extra "D" did not count against Ember at Union Stn).
Qwen: not run, every attempt timed out (3 attempts of the 3 batches, then the cap). Opus 13/24 and Astra 17/24 are the part 3 and part 4 runs (their own captures, the same
24 questions drawn by the same rule), so the four are not strictly the same pictures. The `Journey questions:` line below stays as it is: Ember reached 20 of 24,
but its two wrong answers differ from each other and are not a consistent wrong answer.

**Cost of one weekly run, per model** (the weekly step: critique, check, journeys, second look; plus the reading arm where measured):

| model | tokens | money or plan use |
| --- | --- | --- |
| Ember | 336,527 (weekly step, part 4c); journeys first pass alone about 78,000 | free |
| Qwen3.8-max | not measured as a weekly step (reading arm 54,247; this part's judging 39,193 over 3 batches) | about 0.29 reported per 3 batches of ten pictures pairs; shared OpenCode plan |
| Astra 6.3 | 737,816 (weekly step); about 1,124,000 with the reading arm | about 1.3 percent of the Codex weekly limit (2.0 with reading), from part 4 |
| Opus | 373,196 (weekly step); about 700,000 with reading | $1.01 (weekly step); about $1.73 with reading |

Codex plan use for Astra's four judging calls (read from the `rate_limits` of Codex's own session log by a small probe call before and after): 5-hour window
44 percent before, 74 after; weekly window 36 before, 41 after. The probes themselves were slow and one hung and was repeated, and the account is shared, so the
5 points of the weekly window are an upper bound for 273,426 tokens (about 5 percent is far above part 4's 1.3 percent for 737,816 tokens; the difference is other work).

Gotcha found: `opencode run` picks up the repo's `opencode.json` through the `PWD` environment variable even when the child's folder is empty, and then answers
"OpenCode Go requires an API key". Run model scripts as `env PWD=/tmp node ...` from the repo (nothing was fixed in `model.mjs`; the judging script names its
own model as allowed for the run, so Opus needs no change to `look.premium`). `look.model` is unchanged (Ember).


## Part 2 (4d): no premium model was reachable yet (since measured: parts 3 and 4)

Model calls served: 0 of 120; spend 0. Opus: `claude -p --model claude-opus-5-5` answered "Not logged in" on the first reading call, because the job's
Claude Code login token was not in the job's environment (`claude auth status`: `loggedIn: false`), so no Opus arm ran. Astra 6.2: one tiny test call,
`codex exec -m gpt-6.2-astra`, was rejected with exactly: `The 'gpt-6.2-astra' model is not supported when using Codex with a ChatGPT account.`
(`code: model_not_found`, `subreason: model_not_in_accessible_catalog`), so 6.2 is not measured either. The pins capture was regenerated and the
64-label reading selection (taken from the stored Muse rows) and the 40-finding audit sample were rebuilt (39 of 40 findings identical to
`audit-muse-index.json`; `label-covered#2` drew a different label because the capture is not byte-identical), so the arms were one command each
once a model was reachable. `look.model` stayed `opencode-go/muse-ember-1.1-free`: no measured model is more accurate on the whole table
than Ember at no cost except Qwen on reading alone, and Qwen was not measured on audit or journeys, so no switch is justified. A weekly run on Ember
spent 336,527 tokens and no money (the 4c measurement); that is the only measured weekly spend.

## Journey questions: the expected answers were wrong (fixed in 4d)

Before any model was blamed, the 24 questions' expected answers (`truth`) were checked against `public/data/stations.geojson` and
`qa/screen/look/weekly.mjs` was fixed; no model call was needed. Faults found in `muse-weekly-model-report.json`:

- The truth for "which lines stop at X" was the lines of the one drawn mark nearest the label (a mark carries only the lines drawn through it).
  Union Stn got "N", "A" or "B, G" in three different questions; the station file says A, B, C, E, G, N, W. Truth now comes from the stations file.
- A name label was joined to the nearest station mark within 80 px, whatever its name, so "Denver Airport" was asked with the truth of an Eastlake mark
  ("N"). Now a label names a station only when its first word is the station's and that station's own mark is in the view.
- The same station was asked up to three times in a view (one question per mark), and "ride from Eastlake to Eastlake" was asked because two marks
  of one station counted as two stations. One question per station; the two ends of a ride must be different stations.
- Scoring compared the answer as a whole string, so "A, B, C, E, G, N and W lines." was wrong against "A, B, C, E, G, N, W". Lines are now compared as
  sets and a ride question as yes or no (on yes, a shared line named); a trace-wrong needs the same wrong answer twice, as before.
  Test: `test/screen-trace.test.mjs`.

So the 5/24 of 4c is not a measure of the model: most expected answers were wrong. The questions changed, so rescoring needs new calls,
which could not be made.

Journey questions: not trusted (best model measured, Astra 6.3: 17 of 24, 4 trace-wrong; see Part 4). Reason: Opus answered 13 of 24 of the corrected questions right (needs 20). Its wrong answers were not "same wrong answer
twice" by the scoring rule (0 trace-wrong), but they are consistent in substance: 11 wrong, and in every one the second call said what the first said
in other words, because the picture shows only the badge letters that are drawn (Union Stn shows only B; Lincoln only T; the Littleton / Mineral
badge reads as D or is hidden), while the station file lists every line that stops there. The questions ask for the data's truth from a picture that
does not carry it, so even the strongest model measured cannot reach 20 of 24 without guessing.

## Part 3 (4d): Opus measured

Run on the Mac with Claude Code logged in through a token file (`LOOK_CLAUDE_TOKEN_FILE`); smoke test `{"ok":true}`. Inputs: the pins capture regenerated
(35 views, both themes); reading selection = the 64 labels of `muse-1x-b10.json`; audit = the stored 40-finding `audit-muse-index.json` used as it
is (its stored sentences and crop paths; the rebuilt sample had the same 40 keys, but 7 sentences differed by a decision note or a figure, so the stored
ones were used). Files: `notes/look/opus-1x-b10.json`, `opus-audit-single-answers.json`, `opus-audit-batched-answers.json` (and summaries),
`opus-weekly-model-report.json`. Astra 6.2 is not on the Codex account (`model_not_in_accessible_catalog`) and stays not measured; Astra 6.3 was measured in part 4.

| arm | calls | tokens (in + out) | seconds | cost |
| --- | --- | --- | --- | --- |
| smoke test | 1 | 36,621 | - | $0.06 |
| reading 1x, ten per call | 7 | 326,700 | 110 | $0.73 |
| weekly, end to end (critique, check, journeys, second look) | 7 | 373,196 | 139 | $1.01 |
| audit, ten per call | 4 | 387,492 | 179 | $1.13 |
| audit, one per call | 40 | 1,586,584 | 450 | $3.26 |
| total | 59 of 120 | 2,710,593 | - | $6.18 |

Reading: clean 25/30 (1 one-off, 4 cannot-read), spread 14/30 (1 one-off, 15 cannot-read), pinned 0/4. Opus reads what is drawn: the four pinned names
come back with the covered letters missing ("De ver Airport"), so it marks them cannot-read; Ember typed the same gaps. Audit: single and batched
agree on the `sentence` verdict for 28 of 40 (Ember 22 of 40); single said true/false/cannot tell 17/3/20, batched 20/3/17, so Opus says "cannot tell"
far more than Ember did (8 and 5). Journeys: 13 of 24 right, 0 trace-wrong.

**`look.model` stays `opencode-go/muse-ember-1.1-free`.** Opus is not the most accurate model on the table: Qwen3.8-max reads better (26/30 clean, 21/30 spread,
4/4 pinned against Opus 25, 14, 0), Opus ties Ember on spread, beats it on clean controls (25 against 17) and agrees with itself more across audit
modes (28 against 22 of 40), but the audit and journey arms have no ground truth to call a model right, and the journeys sit below the 20 of 24 bar for
reasons that are in the picture, not the model. That is a gain on one arm for money: a weekly run on Opus is about 700,000 tokens, about $1.73 (reading
$0.73 plus weekly step $1.01; the audit is a calibration run, $1.13 batched or $3.26 single), against nothing on Ember, so a small gain does not
justify it. Switching is the one line in `config.mjs`.

## Part 4 (4d): Astra 6.3 measured, and the choice of `look.model`

Run on the Mac through Codex 0.177.3, `codex exec -m gpt-6.3-astra`, **default reasoning** (no reasoning-effort option passed; the Mac's Codex config
file names a reasoning level of its own, which is what "default" meant here). Only the map's own captures. Inputs as in part 3: the pins capture
regenerated (both themes, chromium), the reading selection = the 64 labels of `opus-1x-b10.json`, the weekly step on that capture, and the stored
40-finding audit index with one finding swapped (`thumb-reach#1`: its stored crops could not be rebuilt on this capture, the sampler gave another
thumb-reach finding; the other 39 are the stored ones). Files: `notes/look/astra-1x-b10.json`, `astra-weekly-model-report.json`,
`astra-audit-batched-answers.json`, `astra-audit-index.json`.

| arm | calls | tokens (in + out) | seconds |
| --- | --- | --- | --- |
| smoke test and plan-percent probe | 2 | about 26,000 | - |
| reading 1x, ten per call | 7 | 386,656 (379,995 + 6,661) | 177 |
| weekly step, once (critique, check, journeys) | 6 | 737,816 (729,753 + 8,063) | 233 |
| audit, ten per call (single-call arm skipped by the budget) | 4 | 542,338 (533,713 + 8,625) | 194 |
| total | 19 of 30 | about 1,693,000 | - |

Calls over the whole job: Opus 59 (part 3) + Astra 19 = **78 of 120**.

Codex plan use, read from the `rate_limits` of the `token_count` events in Codex's own session log (`~/.codex/sessions`; `codex exec --json` does not
print them, and `--ephemeral` calls leave no log, so the probe call was not ephemeral): before the first measured call, 5-hour window 2 percent used,
weekly window 30 percent; after the last call, 5-hour 22 percent, weekly 33 percent. The percents are whole numbers, and the account is shared with
other work, so the deltas (20 points of the 5-hour window, 3 of the weekly) are upper bounds on this job's use, with a rounding error of one point.
The weekly arm cannot be read alone (no reading was taken between arms), so it is estimated by its share of the tokens: 737,816 of about 1,667,000
measured tokens is 44 percent, so about 1.3 percent of the weekly limit (0.9 to 1.8 with the rounding); reading plus weekly step (1,124,472 tokens,
67 percent) is about 2.0 percent. Either way a weekly run on Astra is well under the 5 percent line. Opus plan percent was not available (no usage
reading on this Mac; the Claude command line gave tokens and dollars only), so its row has tokens only.

Reading: clean 23/30 (2 one-off, 5 cannot-read), spread 15/30 (15 cannot-read), pinned 1/4 (Wheat Ridge exact; the other three typed with the covered
letters missing and marked cannot-read, as Opus did). Audit (batched only): true / false / cannot tell 5 / 8 / 27, so Astra says "cannot tell" most
of all; it agrees with Opus's batched verdicts on 21 of 40 and with Opus's single-call verdicts on 21. Single against batched agreement for Astra:
not measured. Journeys: 17 of 24 right on the corrected questions; the 7 wrong are five "which lines stop at Union Stn", one Lincoln and one
Littleton / Mineral; 4 are the same wrong answer in both calls (trace-wrong). The wrong answers name lines by colour ("the gold, teal and magenta
lines") or give only the letter drawn, because the picture carries the badge letters and colours that are drawn, not every line the station file lists.

**Choice, by the rule** (cheapest model within 2 items of the best on reading clean/30 and pinned/4, audit agreement /40 where measured, journeys /24
where measured; a model over 5 percent of a weekly limit is excluded unless nothing cheaper is close). Best values: clean 26 (Qwen), pinned 4 (Qwen,
Kimi), audit agreement 28 (Opus; the only models measured on it are Opus 28 and Ember 22), journeys 17 (Astra 6.3; Opus 13; Ember's 5 used the old,
wrong expected answers). Against them: Ember 17 clean, 3 pinned, audit 22, journeys not comparable: not close on reading or audit. Qwen 26 and 4, but
audit and journeys not measured, so it cannot be shown close. Opus 25 clean (close), 0 pinned (4 short), audit 28 (best), journeys 13 (4 short): not
close. Astra 6.3 23 clean (3 short), 1 pinned (3 short), audit not measured, journeys 17 (best): not close. Kimi 20 clean, 4 pinned, nothing else
measured. **No model is close to the best on every arm**, and the two arms that could separate them (audit, journeys) are measured on at most two
models. So nothing beats the free model on the rule, and **`look.model` stays `opencode-go/muse-ember-1.1-free`**, the owner's choice.

For the owner: if reading is what matters, the runner-up is Qwen3.8-max (best on reading, 54,247 tokens for the reading arm, shares the OpenCode plan);
Astra 6.3 is the best measured on journeys (17/24) and reads cleanly (23/30), at about 2 percent of the Codex weekly limit a run (reading plus weekly
step), but it reads the four pinned names worse than Qwen (1/4 against 4/4) and its audit verdicts are mostly "cannot tell". Opus is the most
self-consistent on the audit and costs about $1.73 a run. Switching to any of them is the one line in `config.mjs`.

**Journey questions: not trusted.** The best model measured (Astra 6.3) answered 17 of 24 right (needs 20), and 4 of its 7 wrong answers are the same
wrong answer in both calls. The cause is the one found with Opus: the picture does not carry every line a station file lists.

## Measured on the chosen model

(Numbers from the Mac run of stage 4c, below under "Muse measured"; the weekly journey scores there used the old, wrong expected answers.)

Earlier results to compare with (stage 4b, an earlier picture-reading model, 1x crops of the rider's screen, ten per call;
`notes/look-b.md`, `notes/look/rider-1x-rows.json`): clean controls read exactly 21 of 30; the four pinned names: Eastlake one digit off,
the other three exact; spread over `coveredPx` as in the table of `notes/look-b.md`. The 3x arm read all four pinned names exactly.
Audit (`notes/look/audit-b-answers.json`, one finding per call): per-kind shares of true, false and cannot-tell in `notes/look/audit-rates.json`.
The stored runs kept no per-label keys or pictures, so agreement with them is by rate, not by label.

## Muse measured

Measured 2026-12-12 on the pins capture (35 views, both themes), model `opencode-go/muse-ember-1.1-free`
(the configured `look.model`), through OpenCode. Reading test selection: 4 pinned + 30 spread + 30 clean
controls (`notes/look/muse-1x-b10.json`, `muse-3x-b10.json`, `muse-1x-single.json`). Outcomes are the
reading test's own (`exact`, `one-off`, `wrong`, `cannot-read`); a `cannot-read` still records what the
model typed.

Reading accuracy on known answers:

| arm | clean exact | spread exact | pinned exact |
| --- | --- | --- | --- |
| 1x, ten per call (7 calls) | 17/30 (12 cannot-read, 1 one-off) | 14/30 (14 cannot-read, 1 one-off, 1 wrong) | 3/4 |
| 3x, ten per call (7 calls) | 29/30 (1 one-off) | 19/30 (11 cannot-read) | 0/4, all cannot-read |
| 1x, one per call, pinned only (4 calls) | - | - | 2/4 |

Pinned labels, as typed (person's judgement in brackets):

| label (coveredPx) | 1x batched | 3x batched | 1x single |
| --- | --- | --- | --- |
| Eastlake 0.208 (lost) | "stlake / 124th Ave", cannot-read | "E stlake / 1 4th Ave", cannot-read | "stlake / 1:4th Ave", cannot-read |
| RidgeGate 0.243 (lost) | "RidgeGate Parkway", exact | "RidgeGate Pa ay", cannot-read | "RidgeGate Parkway", exact |
| Denver Airport 0.074 (read) | "Denver Airport", exact | "De ver Airport", cannot-read | "De ver Airport", cannot-read |
| Wheat Ridge 0.059 (read) | "Wheat Ridge / Ward Road", exact | "W eat Ridge / Ward Road", cannot-read | "Wheat Ridge / Ward Road", exact |

Spread exact rate by coveredPx band (1x batched; n=9 in the first band, 3 in each other):
0-0.02: 5/9; 0.02-0.05: 1/3; 0.05-0.1: 1/3; 0.1-0.15: 2/3; 0.15-0.2: 1/3; 0.2-0.3: 2/3; 0.3-0.5: 0/3; 0.5-1: 2/3.
At 3x the same bands read 8/9, 2/3, 2/3, 2/3, 3/3, 2/3, 0/3, 0/3: cleaner at low coverage, still nothing exact
once at least 30% of the name is covered.

Against the earlier model (above): at 1x its clean controls were exact 21/30; Muse reads 17/30. Its Eastlake
was one digit off; Muse cannot read Eastlake at any scale tried. At 3x the earlier model read all four pinned
names exactly; Muse reads none exactly at 3x (both "lost" names and both "read" names come back cannot-read,
though the typed text is close). The one place Muse is ahead is clean controls at 3x (29/30). Because the 1x
clean count is below 21/30 and Eastlake is worse, two other image-reading models were tried on the same
selection at 1x, ten per call (7 calls each; `notes/look/qwen-1x-b10.json`, `notes/look/kimi-1x-b10.json`):

| model | clean exact | spread exact | pinned exact | tokens (in+out) | reported cost | wall time |
| --- | --- | --- | --- | --- | --- | --- |
| qwen3.8-max | 26/30 | 21/30 | 4/4 | 54,247 | 0.4329 | 901 s (14.1 s/item) |
| kimi-k3 | 20/30 | 18/30 | 4/4 | 140,681 | 0.8037 | 354 s (5.5 s/item) |

Qwen3.8-max is the measured better reader on this test: the only one above the earlier model's 21/30 clean controls (Muse 17/30), and all four
pinned names exact (Muse 3/4 at 1x). It draws on the plan's shared limits (the 7 reading calls reported 0.43); Muse Ember is free.
**Chosen: `opencode-go/muse-ember-1.1-free`** (`look.model` in `config.mjs`), the owner's choice. Switching to Qwen is that one line
(or `--model` on each script). Qwen was measured on the reading test only; the audit and weekly numbers below are Muse's.

Audit (40 findings, 2 per kind from the pins run; `notes/look/audit-muse-index.json`,
`audit-muse-single-answers.json`, `audit-muse-batched-answers.json`): with only 2 findings per kind the
per-kind shares can only be 0%, 50% or 100%, so they are not comparable as rates with `audit-rates.json`
(earlier model, up to 12 per kind). Overall Muse said true/false/cannot-tell 19/13/8 one finding per call
and 24/11/5 ten findings per call. Per kind (prior true share from `audit-rates.json`; Muse one-per-call
then ten-per-call, as true/false/cannot of 2):

| kind | prior true | Muse 1/call | Muse 10/call |
| --- | --- | --- | --- |
| chrome-covers | 0% (8) | 0/2/0 | 2/0/0 |
| chrome-faint | 20% (5) | 1/0/1 | 1/1/0 |
| control-unnamed | no prior | 1/0/1 | 0/0/2 |
| end-detached | 33% (12) | 1/1/0 | 2/0/0 |
| gap-thin | no prior | 2/0/0 | 2/0/0 |
| ink-thin | no prior | 1/0/1 | 2/0/0 |
| label-covered | 25% (12) | 0/2/0 | 1/1/0 |
| label-cut | 67% (12) | 2/0/0 | 2/0/0 |
| label-faint | 50% (12) | 1/0/1 | 1/1/0 |
| label-far | 17% (12) | 1/1/0 | 1/1/0 |
| label-under-control | 75% (12) | 2/0/0 | 2/0/0 |
| line-gap | 0% (4) | 0/2/0 | 0/2/0 |
| line-wobble | 100% (3) | 1/1/0 | 2/0/0 |
| mark-covered | 8% (12) | 0/2/0 | 0/2/0 |
| mark-off-line | 50% (2) | 0/2/0 | 1/0/1 |
| name-missing | 67% (3) | 2/0/0 | 0/2/0 |
| names-uneven | 0% (12) | 1/0/1 | 1/1/0 |
| number-rotated | 17% (12) | 2/0/0 | 2/0/0 |
| number-sparse | 0% (12) | 1/0/1 | 0/0/2 |
| thumb-reach | no prior | 0/0/2 | 2/0/0 |

Where Muse agrees with the prior direction on both findings (line-gap, mark-covered, label-cut,
label-under-control) it matches `audit-rates.json`; where it does not (chrome-covers batched 2/0/0 against
a prior 0/8, number-rotated 2/0/0 twice against a prior 17%, name-missing split between the arms) two
findings cannot settle it. The two Muse arms agree on the `sentence` verdict for only 22/40 findings
(55%): batching moves verdicts, mostly towards true. Single and batched timings: one per call took
42 logged calls and 3,304 s wall for 40 findings including two 300 s timeouts (82.6 s/item,
963,167 tokens, about 24,079 tokens/item, reported cost 0); ten per call took 5 logged calls and
1,557 s wall including two 300 s timeouts on the last batch (38.9 s/item, 330,682 tokens, about
8,267 tokens/item, reported cost 0). Resuming after a timeout reuses the cache and the saved answers,
so a rerun of a finished batch costs no call.

Weekly step end to end on the pins capture (`--from pins --set pins --weekly`): 7 calls, 336,527 tokens
(266,116 in, 70,411 out), reported cost 0.0000, 521 s; `report.html` shows the calls, tokens and cost in
its head and `model-report.json` was written (`notes/look/muse-weekly-model-report.json`). The critique
covered 7 views (the pins set has no shot/district views, so it fell back to the first view of each
drawing) and 6 of its claimed fixes were confirmed by the second call. Of 24 journey questions the model
answered 5 right; 15 were wrong the same way twice (`trace-wrong`). First attempt at this step made zero
model calls: `parseArgs` treated `--weekly` as a flag taking a value, so `--weekly` last set it to
undefined and the run stayed rules-only. `--weekly` is now a boolean flag like `--keep` (run.mjs), and
the rerun above is the measured one.

Reading arms, for scale: Muse 1x batched 7 calls, 186,258 tokens, reported cost 0, 544 s (8.5 s/item,
2,910 tokens/item); 3x batched 7 calls, 113,998 tokens, reported cost 0, 473 s (7.4 s/item, 1,781
tokens/item); 1x single pinned 4 calls, 69,343 tokens, reported cost 0, 169 s (42 s/item, 17,336
tokens/item). Total for this measurement: 86 logged model calls (18 reading incl. single, 47 audit,
7 weekly, 14 fallback reading), plus 4 timed-out attempts that the 300 s limit killed before they were
logged (90 invocations). Muse's reported cost was 0 throughout; the fallback reading runs reported
0.4329 (qwen3.8-max) and 0.8037 (kimi-k3).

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

Journey questions: not trusted. The model answered 5 of 24 right and was wrong the same way twice on 15 (weekly step above), so `trace-wrong` files no issue. Change this line to `Journey questions: trusted` only after a reading test shows the questions are answered right more often than they are wrong.

## Stage 4e: trusting the free weekly model (2026-12-13)

What was built: an unreadable second look is retried once with a reminder and counted (`parseFailures`, `retries`, `secondLook` in
`model-report.json`; a failed retry is no answer, never agreement); OpenCode runs with `PWD` set and only a `-free` model; `judge.mjs` obeys the
rules of `model.mjs`; every weekly run re-scores the frozen 40-item answer key on a free `look.model` (`drift.mjs`, floors 34 of 40 right and
17 of 20 caught in `look.drift`); the fallback in `look.premium` is Opus 5.5 (`claude-opus-5-5`), which the weekly job runs with the token file.

Drift check, first run on the Mac (4 calls, 582 s): **38 of 40 right, 19 of 20 caught, 19 of 20 rejected**, 0 parse failures. It clears both floors.

Journey questions, the full weekly journey questions on the free model, twice, on one day's captures (35 views, both themes):

| run | right of 24 | second look | result |
|---|---|---|---|
| A | 19 | 5 asked, 5 parsed, 0 retried, 0 unparsed; 0 `trace-wrong` | below the bar of 20 |
| B | none | the run crashed in the first look: the model answered in prose, not JSON, twice on the first batch ("bad answer twice") | no score |

Journey questions: not trusted. Run A scored 19 of 24 (the bar is 20) and run B gave no score: the first look's answer could not be read as JSON after
the model layer's retry, and the run stopped before the second look. The bar is not loosened. Two things stand out for a next try: run A's five
wrong answers were all "which lines stop at a station" and the second look's answers were long prose with the right lines left out, so the questions
themselves ask more of the picture than the model reads; and the first look has no retry beyond the model layer's, so one unreadable batch ends the
whole weekly step (the second look no longer does).
