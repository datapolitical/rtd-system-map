# 2026-12-20: a station's line letters are one compact group, clear of its lines (#950)

Follows #922/#944 (one drawing's labels at rest) and #584 (a row per platform group).

## The fault

The design-review scorecard of the live map (2026-12-19, 15/30) found Union
Station's seven line letters (A B G N C E W) untied to the station at z10 and
z12: one long row of mixed shapes and sizes under the name, lying over the hub's
lines, with each chip's pitch (2r + 2) narrower than the disc as drawn, casing
rim included. At z16 the C, E and W chips were piled over each other on the
orange/purple/teal pack, the W on the FreeRide bend, with the white station bar
behind them: the name is anchored below its mark there, and the row was set at
the anchor, which is the mark itself.

## What changed

1. **One pitch, the disc as drawn.** `chipPitch(r)` is the chip's extent with its
   casing rim (`2 * (r + nameLetterRim)`) plus 2 px of air. The row's chips, its
   measured box and the lettering plan's room all use it, so two chips never
   touch whatever rim their lines carry. Before, the box was measured at the
   rim-included step while the chips themselves were set at `2r + 2`.
2. **Balanced rows.** A name's letters break into rows of at most four,
   centred on one another (`chipRows`: 7 -> 4 + 3, 5 -> 3 + 2). Seven chips
   read as one block instead of a line as long as the name.
3. **The side with the least ink that a phone can show.** The block is set
   below the text on a tie (the design's reading order), else above, right or
   left, whichever has the least rail, mark and street ink under it (`names`,
   `finish`). A side is used only when its group stays within half a phone's
   width of the station, unless no side fits: at z12 Union Station's text ends
   near the screen's edge, and the least-ink side put N and W off it. A name
   anchored below its mark therefore no longer puts the row on the mark and its
   pack.
4. **The end sign stays the whole district's.** On the closer sheets the
   row follows the name's own placement; the line-end sign's re-centring on
   the station applies only where the sign row is built (the whole district),
   keeping #924's spacing and #547's over-the-text rule.
5. **Squares read at the circles' size.** A commuter line's chip is a rounded
   square; it is now set to the circle's area rather than its radius, so its
   corners no longer reach a quarter wider than a light-rail chip.

## Principles

- 4 (association): the letters stand together beside the name they belong to,
  on the clearest side, not spread over other lines.
- 5 (calm): no two chips overlap, and the group is compact.
- 6 (looks designed): one block, one pitch, shapes at one size.
- 1 and 2 are kept: every line ending at the station keeps its letter, and
  only text moves; lines, marks and vehicles do not.

## Measurements and pictures

Captures (job 2413, phone 390x844, both themes; after `1015754b6`, before
`ba0a5e18f`, the merged main): `qa/950-captures/after/` and `before/`, with the
label geometry in each `geometry.json`.

- z10 and z12, one Union Station name with seven chips: after, balanced rows of
  4 + 3 at a 18.7 / 19.5 px pitch; before, one row of 7. At z12 the after group is
  set below the name (its box ends 46.4 px below the station, was 23.4 px) and
  every chip stays within half a phone's width of the station, so N and W are no
  longer cut off by the screen edge.
- z16, two platform name marks: each has its own group (A B G N; C E W), and
  `union-2` / `union-3` frame each label whole. Both themes show the same.
- Commuter square guard (`test/commuter-square-guard.test.mjs`): the filled
  square is 0.8-1.18 times the filled disc, with the corner rounded and symmetric.

Checks (job 2433 for tests, 2436 for recall and plan, both on `1015754b6`):

- `npm test`: 2209 tests, 2207 pass, 1 fail, 1 skipped. The failure is the known
  data-rebuild case in `qa/860-baseline-metrics`: the Table Mesa Dr loss no longer
  appears in a freshly built report (qa/947-station-names/REPORT.md).
- `check:recall`: exit 0, nothing worse than `baseline.json`.
- `check:plan`: exit 1 on one unrecorded gave-way,
  `street-name:Broadway#17` at z15. The same fault is on merged main: job 2456
  built the plan at `ba0a5e18f` and reported the identical fault, so it is not
  from this change. The plan also lists one pre-existing lost street name
  (Colfax Ave, z15 -> 16).
