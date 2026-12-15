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

## Where each phase stands

| Phase | State | Evidence |
|---|---|---|
| 1 Front door | Done (#231) | CONTRIBUTING.md, `.github/ISSUE_TEMPLATE/` (bug, data question, config linking the live site), `.github/PULL_REQUEST_TEMPLATE.md`, SECURITY.md, CODE_OF_CONDUCT.md. The issue's comment records Community Standards at 100% after #231. Private vulnerability reporting, flagged there as needing turning on, now reads `enabled: true`. |
| 2 Stale wording | Done (#246), one residual fixed here | Five sheets everywhere outside the decision log; `.gitignore` no longer calls `public/data.next/` committed. Residual found in this pass: README.md and DESIGN.md still said "add a line to docs/decisions/" though decisions are now one file per change — fixed, and pinned by test. |
| 3 Separate contributor from agent | Done (#660) | CLAUDE.md and DESIGN.md both open with a note to outside contributors naming what is the maintainer's agent setup; README.md has an "Automation (maintainer setup)" section grouping `agent.yml`, `.github/daily/`, `.claude/agents/`, `opencode.json`, `review/`, `status/`, `refresh/` and the `needs Chris` / `made by:` labels; docs/refining.md, docs/verification.md and docs/evaluation.md each lead with the contributor's path. |
| 4 Split DESIGN.md (#68) | Done as #68 defines it | Four documents exist: docs/principles.md, DESIGN.md (specification), docs/decisions/ (decision log, built by `npm run decisions`), docs/measurements.md, plus docs/red-team-reviews.md. DESIGN.md has a contents list and an **In short:** summary at the top of every non-stub section; both are pinned by test. Honest caveat: the specification alone is still 4,431 lines / 279 KB, so "short enough to skim in one sitting" holds only via the contents and summaries, not by length. Moving more spec detail out is a quiet-window decision for Chris, as the issue itself warns. |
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

## Starter issues: prepared for Chris to label

Both labels exist in the repository; zero open issues carry either today.
The #660 comment's candidates, #596 and #188, are closed, so this is a
fresh list from the 25 open issues. Labelling needs Chris's own GitHub
session (a runner must not post to GitHub), so the exact commands are at
the end. Only one issue is honestly ready today; padding the list to 3–5
with the rest of the open list would mislabel multi-week or
agent-harness work as a newcomer's first change.

### Ready now: `good first issue`

- **#578** — Civic Center and Downtown Boulder bus halls are drawn but
  unnamed from zoom 12 to 14. One mechanism (`hallNameFrom` in
  `scripts/lib/sheets.mjs`), a test to pin it in `test/sheets.test.mjs`,
  DESIGN.md and decision-log updates named in its done-when, captures
  already named, 60-minute estimate, milestone "Easy to read". One check
  first: its done-when offers Chris the alternative branch ("Or Chris
  confirms zoom 14 is a deliberate calm-map choice"). Label it only if
  the implementation branch is the wanted outcome. Unchanged on
  2026-12-15: `hallNameFrom` is still 14 in `scripts/lib/sheets.mjs`.

### Ready after one decision from Chris: `good first issue`

- **#185** — An email address for corrections. The work itself is one
  Cloudflare Email Routing rule and one line in the README, but choosing
  the address and the forwarding target needs Chris (the issue says so).
  Update 2026-12-15: an unlanded branch commit (`034a628a`, "Refs #185:
  put the corrections email in the README") already chose
  `map@chrisfnicholson.com` and added it to that branch's README; it is
  not on `main`, and its own message says the routing rule and a delivered
  test message are still needed before the issue closes. Once Chris has
  set the rule and a test message arrives, it is a true first change:
  land the README line.

### `help wanted`, not `good first issue`

- **#313** — Track future Downtown Loop–Peoria light rail service.
  Beginner-readable research against RTD's published sources, but it is
  tracking over time with an explicit "do not change the map yet", so it
  suits `help wanted`, not a first code change. Update 2026-12-15: the
  first verification landed (#664, in `main`); the issue stays open for a
  later service change, and the label is still Chris's to apply.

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

Until at least #578 is labelled, CONTRIBUTING.md's sentence "Small,
self-contained issues are labelled `good first issue`" describes the
intent, not the current list — which is why this pack exists.
