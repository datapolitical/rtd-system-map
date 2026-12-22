# #1179 evidence

The fix: `qa/screen/nightly.mjs` reads the findings store (`--store FILE` or `RTD_SCREEN_STORE`) and marks a
group `quiet` when the store holds a quiet entry for it (same id, key, or place and control). The summary
counts `quiet` apart, and `notBaselined` no longer counts quiet groups. `--from-pack DIR` re-summarises an
existing pack with the store without running checks.

## Red and green

    node --test --test-name-pattern 'quiet: (the 12-22|a store entry)' qa/screen/nightly.test.mjs

- `red.log`: against the code before the fix, 2 tests fail (0 quiet instead of 7; key/place not honoured).
- `green.log`: `node --test qa/screen/nightly.test.mjs`, 27 tests, 27 pass, 0 fail.
- `recall.log`: `npm run check:recall`, exit 0, "nothing worse than baseline.json".
- `npm-test.log`: `npm test`, 2359 tests, 2356 pass, 1 fail, 2 skipped. The one failure is
  `test/load-speed.test.mjs` "the first-frame bundle is fresh" (`first.js` is stale in this checkout); it fails
  the same way with this change stashed, so it is not from it.

## The 12-22 groups

The real pack (`mac/screen-nightly-20261222b`) and the store are not in this checkout, so the test rebuilds
the groups the issue names from their real keys:

- seven shape-direction groups, ids `f9ddbaafb404`, `f0a096915878`, `9e4139634c94`, `9da7c764ec3f`,
  `ab0832a98ffe`, `6e29025e2c18`, `dab3b78dbddd` (from `docs/decisions/2026-12-21-screen-nightly-2478.md`);
- #1173's group, `3c30b3f92381` (`label-covered|LB-02|Jefferson CO Govt-Golden#184`), which stays new.

With the seven quiet entries in the fixture store: 7 quiet, `notBaselined` 1 (`3c30b3f92381`), and the
findings list reports `1 new`, the same group. On the real pack:

    npm run check:nightly -- --from-pack DIR/pack --store ~/rtd-screen/findings.json --out OUT
