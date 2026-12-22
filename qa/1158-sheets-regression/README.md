# #1158: two stale sheets checks (#141, #145)

`node qa/sheets.mjs` on 2026-12-22 main (job 2678, 390x844 chromium, real RTD
data) failed four of twenty-eight checks: #141 and #145, in both themes. Both
issues are closed. Neither is a map fault; both checks were pinned to facts
that later, intentional changes moved.

## #141 "separators are not spoken"

The check asserted `#credit .sep[aria-hidden="true"]` was exactly **2**. The
credit has grown since: the Details button added a separator (`bc262467`,
#303) and the City of Boulder HOP credit added another (`787242a2`). There are
now four, all `aria-hidden="true"`; the `#say` announcement has no raw dot.
The count was incidental, not the promise.

The check now asserts that every visual separator on the page is a middle dot
and is `aria-hidden="true"`, and still that `#say` has no `·`. That is
stronger than the old count: it fails on any separator a screen reader would
read, however many the credit has.

## #145 "the T Line has no letter on the opening sheet"

The check required every rail line in the opening view to have a letter in
the view. The T line is lettered now. W and R are not, and the evidence says
why:

- The opening view moved from z10 to z10.25 in `56223860` (#115, open inside
  the drawing's band). At z10 W's disc is 5 px outside the edge and R's are
  3.5 and 10 px outside; MapLibre still returns those partially visible
  symbols. At z10.25 the nearest W copy is 43 px outside and R's 30-108 px.
- `0578371c` (#951) then capped one line's letters: a pair must not fit the
  380 x 422 exclusion box (`SIZES.letterApart`) and a view may hold at most
  two (390 x 844, `SIZES.letterView`). Its decision record
  (`docs/decisions/2026-12-21-951-letter-repeats.md`) accepts a line with no
  letter where a letter cannot be placed without breaking that rule, and
  records R at z10 as a 6 px near miss.

So the strict promise is no longer the design's. The check now requires every
rail line in the opening view to be lettered **unless every point of its
visible rail is blocked by the two-copy rule** against the line's planned
letters. A line that could take a letter still fails. The control in
`after/measurements.json` (`freeIfLettersLost`) shows that if W's or R's
letters were lost, every sampled point would be free and the check would fail.

## #1127 and #145

`be853bad` (#1127) changes the ink of a drawn disc letter by WCAG contrast. It
does not add or remove a letter feature, and #145 compares the set of rail
routes with the set of letter routes, not their ink. T is lettered at the
opening view in both themes, so #1127 does not touch #145.

## Evidence

- `before/`: `qa/sheets.mjs` on current main, 24/28, #141 and #145 failing in
  both themes; `measurements.json` from the old 6ebd2984 page (opening z10)
  with 393x760 captures, where W and R are still named.
- `after/`: the updated `qa/sheets.mjs`, 28/28; the same captures on current
  main (opening z10.25), where W and R are unlettered and every rail point is
  blocked by the rule.
- `at-6ebd2984/`: the check as written at the commit that closed #141 and
  #145, against that commit's page with this build's data and tiles. #141 and
  #145 pass there; #137 and #147 fail from the old page reading newer data,
  which is why this run is only evidence for the two checks in question.
- `capture.mjs`: reproduces the captures and measurements. The "before" run
  serves a 6ebd2984 checkout's `public/` (page files) with this build's
  `data/`, `tiles/` and `vendor/`:

  ```
  node qa/1158-sheets-regression/capture.mjs http://127.0.0.1:8788/ qa/1158-sheets-regression/after
  node qa/1158-sheets-regression/capture.mjs http://127.0.0.1:8790/ qa/1158-sheets-regression/before
  ```

  To make the old page directory and serve it on 8790:

  ```
  mkdir -p qa/.scratch/old-public
  git archive 6ebd2984 public/index.html public/js public/css public/sw.js public/_headers public/og.png \
    | tar -x -C qa/.scratch/old-public --strip-components=1
  cp -al public/data public/tiles public/vendor qa/.scratch/old-public/
  WRANGLER_REGISTRY_PATH=$PWD/.wrangler/dev-registry-old \
    node node_modules/wrangler/bin/wrangler.js pages dev qa/.scratch/old-public \
    --port 8790 --inspector-port 0 --binding DEV_BYTE_RANGES=1
  ```

The decision is recorded in
`docs/decisions/2026-12-22-1158-sheets-checks.md`.
