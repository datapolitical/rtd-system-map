# Screen checks on GitHub Actions vs the Mac (2026-12-12)

Same commit (7ac555cda, the workflow's own), set `pins`, light theme, live site https://map.chrisfnicholson.com, 15 views, no errors.
Actions: run 49041295631 (PR #481). Mac: mac-job 391 (opencode, branch mac/actions-vs-mac, commit 73803909e).

| | Actions | Mac |
|---|---|---|
| ubuntu-24.04 + chromium (software GL) | 6 min 39 s job; 312 findings | 317 findings |
| macos-latest + webkit | 5 min 10 s job; 316 findings | 319 findings |
| pin score (both engines, all four runs) | 19 judged, found 0, missed 0, 7 not this stage, ok=false | the same |

## What matches
- Same 15 views, same camera and drawing in each, same 514 labels in the same order; label boxes are identical.
- **webkit: macOS runner and Mac agree on every field of all 514 labels.** The finding counts still differ by 1 to 3 per kind (chrome-covers 2 vs 3, chrome-faint 3 vs 4, thumb-reach 7 vs 8), so something other than the label records moves the findings; not traced.
- **chromium: Linux software rendering vs the Mac's GPU rendering.** 120 of 514 labels identical; the rest differ only in measured pixels (ink pixel count by up to 36 px; coverage and faintness fractions by up to 0.22). Findings: label-covered 25 vs 27, chrome-faint 2 vs 4, label-faint 4 vs 5. The differences are all at threshold edges (faint, covered), none is a new kind.

## What it means
- Use macos-latest + webkit when numbers must match the Mac exactly. Use ubuntu + chromium for a quick check of faults (about 1 to 2 fewer edge findings than the Mac's chromium, because software rendering paints text slightly differently). Do not compare a Linux number against a Mac number to a pixel.
- The pins set is only partly proof: all four runs report **"no record" for all 19 pins** (pin score found 0, ok=false), on the Mac as well, so the pinned faults are not found anywhere, by either machine. Both machines agree, so this is not a fault of the runners. It happens before the move to Actions; not investigated here (the pins' view ids against the views the set captures is the first thing to look at). Until that is fixed, "same pinned faults found" cannot be shown, only "same score".
