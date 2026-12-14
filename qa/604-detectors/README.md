# #604: bundle, mark-shape and terminal kinds on the current map

Part of the #248 evaluator plan. This records what was proved on the current
sheet map (qa/screen) and what was retired or accepted unmeasured.

## bundle-flip and bundle-join: must-find plants and pins

`qa/screen/lib/data-families.mjs` (`plantRun`) now finds a real rail bundle on
the finest drawing that raises neither bundle kind clean, then:

- splits one line in the middle of a shared stretch and moves its second half
  across a partner's slot: a **bundle-flip**;
- gives a line that leaves a bundle the other side of a partner: a
  **bundle-join**.

Pins d10 and d11 in `qa/screen/pins-data.json` require each kind in the
planted run and none in the clean run. `node qa/screen/data-checks.mjs --only
relations` reports both found (see `data-checks-relations.md`).

## shape-loop: retired as a fault kind

The real-face match was made tolerant of faces up to 6x smaller (the drawn
strokes are wider than the real ones, so the drawn face is eroded on every
side). Drawing 4, the finest control, still raised 176 findings against 184
before, and the earlier seeded sample judged 0 of 12 real. The kind is
retired as a fault kind: it keeps running as a note, with the reason in
`triageNote['shape-loop']` (`qa/screen/lib/relation-config.mjs`). The detector
and its unit tests are not deleted.

## Mark shape and terminal outline: accepted unmeasured

`SHAPE_CONFIG.acceptedUnmeasured` (`qa/screen/lib/shape-config.mjs`) records
`mark-askew` and `terminal-outline-self-crossing`, each with the rider
consequence. The sheet station features carry a bearing and a tick bearing, so
a mark rule can follow; the 3 terminal polygons are read by no check today.

## Recall and tests

`npm run check:recall` (frozen Classic fixtures) ends with "nothing worse than
baseline.json". The terminal-shape plant is a known miss there (0 of 1), which
is why a current-map equivalent was wanted.

`npm test`: 1576 pass, 0 fail (including the bundle-flip and bundle-join plants
and the shape-loop controls in `test/screen-relations.test.mjs`).
