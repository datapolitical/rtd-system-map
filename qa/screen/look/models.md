# Which model for which step (measured)

Measured 2026-12-12 on the fresh grid run of stage 4a (`notes/look-audit.md`). **Engine caveat:** the former command line
(the former command line, the engine `model.mjs` is built for) answered "Not logged in" in the job's account, so no real call went through
`model.mjs`; it is tested with a fake command only. The measurements below were made by fresh Claude subagents started with a model
override (Haiku or Sonnet), each given only the pictures and the same wording as `read.mjs`/`audit.mjs`, no repository and no
answers. A run through the command line should be repeated once before the weekly sweep relies on these numbers.
Calls: 90 subagent runs in all (64 + 18 reading, 7 + 1 audit), under the cap of 500. Tokens are known only for a whole batch
(the subagent total includes the run's own overhead and cannot be split by model): reading test 1,084,000 for 64 runs (32 Haiku, 32
Sonnet), calibration 323,000 for 18 Sonnet runs, audit 499,000 for 7 Sonnet runs (268 findings), re-audit 59,000 for 1.

## Reading test (type the label's text; `look/read.mjs`)

Pictures: the map-only capture, 8 css px margin, 3x, PNG, never shrunk (all under 1,568 px). Comparison ignores case, accents, spaces,
line breaks and punctuation. 60 clean controls (ink 0.95 or more, nothing over, under or cut; from the pins run, both themes)
and 60 damaged labels (coveredPx 0.05 or more, from the grid run; 43 of them in classes whose drawn text is the record's text).

| model | per call | clean controls read exactly | damaged read exactly (all 60) | damaged, comparable classes (43) |
| --- | --- | --- | --- | --- |
| Haiku | 10 | 58 of 60 (96.7%) | 32 of 60 | 32 of 43 (74%) |
| Sonnet | 10 | **59 of 60 (98.3%)** | 35 of 60 | 35 of 43 (81%) |
| Haiku | 1 | 10 of 10 | 6 of 10 | 6 of 7 |
| Sonnet | 1 | 10 of 10 | 6 of 10 | 6 of 7 |

The one-per-call arm is 20 labels (10 clean, 10 damaged), not 120, to keep to the call cap; it says one per call is no worse than ten,
not more. On the same 20 labels at ten per call: Haiku 10/10 clean, 5/10 damaged; Sonnet 10/10 clean, 7/10 damaged.

The misses among clean controls: Haiku read a bus-number box as "35 A3" for "38, 43" (a real misread) and both models typed
"DENVE" for a place name drawn "DENVER": the capture's box for that label stops before its last letter (wide letter spacing), so
the crop itself is cut. Without that label Haiku is 58 of 59 (98.3%), Sonnet 59 of 59.

**Choice: Sonnet, ten per call**, the only setting at 98% or more on all 60 controls without dropping one. Haiku at ten per call is
within one label of it (and over 98% once the clipped crop is dropped), so it is the cheaper fallback if the number of labels grows;
re-measure before using it for the `lost` check, where a wrong "exact" read removes a fault. Ten per call keeps the pictures apart
and costs one call per ten labels; one per call showed no gain at this sample size.

## Audit (is this sentence true of the crop pair; `look/audit.mjs`)

Sonnet, one finding per call (two pictures). Not measured on Haiku (no budget for a second 268-finding pass). Measured by the
builder's own look at 25 of its answers: it agreed with the model's true/false/cannot-tell on 19 of 25 (76%); five of the six
disagreements are "I cannot tell" against a firm call; one is a true/false split (`mark-covered#17`). Details: `notes/look-audit.md`.

## Steps not measured here

The sweep, the critique and the journey questions belong to stage 4b. Use Sonnet ten per call for anything that reads text, and the
audit's wording (it asks three separate things: is the sentence true, would a rider see a fault, does the wording describe the picture).
