# #229 contributor-friendliness: audit and starter-issue pack

Audited 2026-12-14 at `a837f1d0` (job 1068). Method: read issue #229 in
full including comments; checked every checklist item against the files on
`main`; ran a relative-link and anchor audit over README.md,
CONTRIBUTING.md, CLAUDE.md, SECURITY.md, docs/architecture.md,
docs/development.md, docs/refining.md, docs/verification.md,
docs/evaluation.md, qa/README.md and DESIGN.md (0 broken); queried GitHub
for label counts and the private-vulnerability-reporting setting.
`test/contributor-docs.test.mjs` now pins the in-repo invariants below.

Re-audited 2026-12-15 (job on `mac/229-auto-...`, base `8cc68083`): the
pinning test passes 10/10 after adding the Node 22 pin it found missing
(below); `npm run dev` served the map on the assigned port and the three
390x844 Chromium captures in this folder (`opening-light.png`,
`opening-dark.png`, `downtown-z14-light.png`, read by eye) show the
drawing rendering in both themes. `npm run check` ran 82 tests: 66 passed,
16 failed, in clusters unrelated to this docs-only diff (lowzoom-names
`fixture@84` internal errors in both themes, the Key touch-tap test, the
Alameda bus-selection tile test, and two startup-tiles tests; the diff
touches no map code, and this checkout pairs `8cc68083` code with a copied
live build's data). GitHub could not be re-queried from that runner
(`gh` returned 401), so label counts below are the 2026-12-14 figures,
unchanged in-repo since.

Re-audited once more 2026-12-15 (this job, branch `mac/229-auto-...`,
base `5d0bdcb6`, which includes #755): `test/contributor-docs.test.mjs`
passes 10/10 under `node --test`, and every in-repo phase below still
holds. The three 390x844 Chromium captures in this folder were read
again: the sheet map renders in light and dark, with the opening view and
Downtown at z14 legible. Full `npm test`: 1989 tests, 1984 pass, 2 fail,
3 skipped; both failures are real-data carry regressions in
`test/lettering-plan.test.mjs` (texts 37 and 38, zoom 14 to 16) against
the copied live build data, not anything this docs-only branch changed.
`gh` is still blocked here (401), so GitHub-side facts (label counts,
private reporting) remain the 2026-12-14 query.

Audited again 2026-12-16 (this job, base `b4ac4f74`): the pinning test still
passes 10/10, the DESIGN.md options were re-measured and each one was tried
against the test (below), and the wiki output of each was generated to check
what a split would remove from the published wiki. `#578`'s mechanism is
still there (`hallNameFrom: 14` in `scripts/lib/sheets.mjs`). Full
`npm test` on 2026-12-16: 1,999 tests, 1,992 pass, 4 fail, 3 skipped; all
four failures are real-data carry regressions in
`test/lettering-plan.test.mjs` (37, FF, Champa St, W Coal Mine Ave) against
the copied live build data, not this docs-only branch.

## Where each phase stands

| Phase | State | Evidence |
|---|---|---|
| 1 Front door | Done (#231) | CONTRIBUTING.md, `.github/ISSUE_TEMPLATE/` (bug, data question, config linking the live site), `.github/PULL_REQUEST_TEMPLATE.md`, SECURITY.md, CODE_OF_CONDUCT.md. The issue's comment records Community Standards at 100% after #231. Private vulnerability reporting, flagged there as needing turning on, now reads `enabled: true`. |
| 2 Stale wording | Done (#246), one residual fixed here | Five sheets everywhere outside the decision log; `.gitignore` no longer calls `public/data.next/` committed. Residual found in this pass: README.md and DESIGN.md still said "add a line to docs/decisions/" though decisions are now one file per change — fixed, and pinned by test. |
| 3 Separate contributor from agent | Done (#660) | CLAUDE.md and DESIGN.md both open with a note to outside contributors naming what is the maintainer's agent setup; README.md has an "Automation (maintainer setup)" section grouping `agent.yml`, `.github/daily/`, `.claude/agents/`, `opencode.json`, `review/`, `status/`, `refresh/` and the `needs Chris` / `made by:` labels; docs/refining.md, docs/verification.md and docs/evaluation.md each lead with the contributor's path. |
| 4 Split DESIGN.md (#68) | Done as #68 defines it | Four documents exist: docs/principles.md, DESIGN.md (specification), docs/decisions/ (decision log, built by `npm run decisions`), docs/measurements.md, plus docs/red-team-reviews.md. DESIGN.md has a contents list and an **In short:** summary at the top of every non-stub section; both are pinned by test. Honest caveat: the specification alone is still 4,521 lines / 285,942 bytes, so "short enough to skim in one sitting" holds only via the contents and summaries, not by length. Moving more spec detail out is a quiet-window decision for Chris, as the issue itself warns; the options and sizes are in "DESIGN.md length" below. |
| 5 Orientation and onramp | Done except labelling | docs/architecture.md shows the pipeline stages; qa/README.md maps current, historical and agent-tooling folders; Classic/historical npm scripts carry a `classic:` prefix (pinned by test); releases v1.0, v1.1 and v2.0 each list their closed issues, so the optional CHANGELOG is not needed. Labelling starter issues is the one item left (below). One gap found 2026-12-15 and fixed: README.md and CONTRIBUTING.md said "You need Node 22" but a fresh clone carried no `.nvmrc` and no `engines` field to say so; both are now pinned and tested (CI already pinned `node-version: 22` itself). |

Clone-to-check path: every command CONTRIBUTING.md names (`npm install`,
`npm test`, `npm run build:data`, `npm run dev`, `npm run check`) exists in
package.json (pinned by test). A literal fresh-clone run was not done here
or on 2026-12-15: these runners may not run `npm install`, and their
`public/data/` is a copy of the live build, so neither can stand in for a
clone. What was run 2026-12-15 is the rest of the path: `npm run dev` on
port 8794 (the assigned 8795 was already held by a pre-existing process
this job did not start or touch, so its own Live relay was not started;
the sheet-map checks need none), then `npm run check` (66 passed /
16 failed as above), plus the captures in this folder.

## DESIGN.md length: options for Chris

The one part of phase 4 the issue leaves open is whether the specification
itself should get shorter. It is 4,521 lines / 285,942 bytes today, across
24 H2 sections and 75 headings. The contents list and the **In short:**
summary at the top of every section make it skimmable, which is how #68
defined the split; by raw length it is still not a one-sitting read. A future
move is mechanical but broad, so the issue asks for Chris's quiet window
rather than a runner's judgment.

Numbers below are measured on `b4ac4f74`. Each option was also tried in a
scratch copy: its sections were moved out, the headings were left with a
summary and a pointer, and `test/contributor-docs.test.mjs` was run against
the result. All four pass.

| Option | What moves | Lines / bytes moved | DESIGN.md left |
|---|---|---:|---:|
| A | leave it | 0 | 4,521 / 285,942 |
| B | `## Five sheets` to a new docs/sheets.md | 667 / 47,186 (16.5%) | 3,854 / 238,756 |
| C | `### Bus routes`, `### Stations`, `### Symbols`, `### Shared track` to a new docs/drawing.md | 894 / 60,506 (21.2%) | 3,627 / 225,436 |
| D | `### Frequency and schedules`, `### Live data`, `### Departures`, `### Trains that aren't a line` to a new docs/data.md | 464 / 28,662 (10.0%) | 4,057 / 257,280 |
| E | B and C together | 1,561 / 107,692 (37.7%) | 2,960 / 178,250 |

Safeguards, checked per option:

- Contents anchors: only B and E touch a listed H2. Keeping the heading with
  its summary leaves the `#five-sheets` entry resolving.
- Relative links: D moves the one `[docs/hop-source.md](docs/hop-source.md)`
  reference (line 732), which must become `hop-source.md`; B, C and E move
  none.
- Internal anchors: no moved text links to an anchor outside itself, and
  nothing outside links to a moved H3 anchor.
- Stub summaries: `## Five sheets` already has its **In short:** line. The
  moved H3s have none, so C and D each need four hand-written one-line
  summaries; that part is editorial, not mechanical.
- The wiki: `.github/workflows/wiki.yml` publishes DESIGN.md as one wiki page
  per H2 (`scripts/wiki.mjs`). Run on each candidate, the Five sheets page
  falls from 668 lines to 7 after B or E, the Map design page from 1,332 to
  454 after C or E, and the Data page from 635 to 187 after D. Keeping the
  wiki complete adds the new document(s) to the wiki script's sources (and
  to the workflow's paths). It also keeps the quoted cross-references (10
  "Bus routes", 3 "Stations", 2 "Live data", 1 each "Symbols", "Departures"
  and "Five sheets") pointing at a page rather than plain text.

Nothing here should be done until Chris picks an option and a quiet window.

## Starter issues: prepared for Chris to label

Both labels exist in the repository; as of the 2026-12-14 GitHub query,
zero open issues carried either. This runner cannot re-query (`gh` is
blocked), so that is still the last count. The #660 comment's candidates,
#596 and #188, are closed, so this is a fresh list from the 25 open issues
then. Labelling needs Chris's own GitHub session (a runner must not post to
GitHub), so the exact commands are at the end. Only one issue is honestly
ready today; padding the list to 3–5 with the rest of the open list would
mislabel multi-week or agent-harness work as a newcomer's first change.

### Ready now: `good first issue`

- **#578** — Civic Center and Downtown Boulder bus halls are drawn but
  unnamed from zoom 12 to 14. One mechanism (`hallNameFrom` in
  `scripts/lib/sheets.mjs`), a test to pin it in `test/sheets.test.mjs`,
  DESIGN.md and decision-log updates named in its done-when, captures
  already named, 60-minute estimate, milestone "Easy to read". One check
  first: its done-when offers Chris the alternative branch ("Or Chris
  confirms zoom 14 is a deliberate calm-map choice"). Label it only if
  the implementation branch is the wanted outcome. Re-checked on
  `5d0bdcb6`: `hallNameFrom` is still 14 in `scripts/lib/sheets.mjs`.

### Ready after one decision from Chris: `good first issue`

- **#185** — An email address for corrections. The work itself is one
  Cloudflare Email Routing rule and one line in the README, but choosing
  the address and the forwarding target needs Chris (the issue says so).
  Update 2026-12-15: an unlanded branch commit (`034a628a`, "Refs #185:
  put the corrections email in the README") already chose
  `map@chrisfnicholson.com` and added it to that branch's README; it is
  not on `main` (re-checked on `5d0bdcb6`), and its own message says the
  routing rule and a delivered test message are still needed before the
  issue closes. Once Chris has set the rule and a test message arrives, it
  is a true first change: land the README line.

### `help wanted`, not `good first issue`

- **#313** — Track future Downtown Loop–Peoria light rail service.
  Beginner-readable research against RTD's published sources, but it is
  tracking over time with an explicit "do not change the map yet", so it
  suits `help wanted`, not a first code change. Update 2026-12-15: the
  first verification landed (#664) and the 2026-12-15 refresh (#752,
  `97a2101a`) is in `main`, both reading the R line ending at Peoria with
  no rail in the loop; the issue stays open for a later service change,
  and the label is still Chris's to apply.

### Considered and rejected, with reasons

- **#587, #589** (first-visit load speed, 180 / 120 min): the measuring
  harness and waterfalls live in the mini results repo
  (`qa/loadspeed-1214/`), not this repository, so a newcomer cannot
  reproduce the baseline from a clone.
- **#34** (dark-mode hourly buses): labelled `classic`, already
  `in progress`, and the fix is a colour/width tradeoff needing visual
  judgment against DESIGN.md's contrast figures.
- **#115** (rail breaks below zoom 10): `classic`, `in progress`,
  multi-zoom geometry.
- **#100** (Route 483 curl): its own scope check records the fault is
  absent on the current sheets and retained only for Classic.
- **#347** (Boulder HOP): the HOP is now drawn through the general
  extra-feed parser (docs/decisions/2026-12-14-extra-feeds.md); what
  remains open there is the feed licence question, a maintainer task.
- **#437** (January 2027 service change): date-critical maintainer
  rebuild, not a starter task.
- Everything else open is a large enhancement or plan (#11 at 240 min,
  #13 at 480 min, #24, #82, #159, #235, #241, #242, #243, #331, #333) or
  already `in progress`.

## Commands for Chris

```sh
gh issue edit 578 --add-label "good first issue"   # after choosing its implementation branch
gh issue edit 313 --add-label "help wanted"
# once the corrections address exists and a test message arrives:
gh issue edit 185 --add-label "good first issue"
gh issue list --label "good first issue" --state open
```

## Decisions needed from Chris

1. #578: implement the zoom-12.5 hall names, or confirm zoom 14 as a
   deliberate calm-map choice and close it won't-fix (label only in the
   first case).
2. #185: pick the corrections address and forwarding target, create the
   routing rule, then it can be labelled and picked up as a first change.
3. #313: label `help wanted`, or leave unlabelled as a tracking issue.
4. DESIGN.md length: pick option A–E above (or another cut) and name the
   quiet window; the move is then one mechanical change that keeps the
   summaries and anchors, adds the new doc to the wiki sources, and re-runs
   `test/contributor-docs.test.mjs`.

Until at least #578 is labelled, CONTRIBUTING.md's sentence "Small,
self-contained issues are labelled `good first issue`" describes the
intent, not the current list — which is why this pack exists. Softening
that sentence would hide the gap rather than close it.
