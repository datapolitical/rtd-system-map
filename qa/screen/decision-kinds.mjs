// Which decisions each check kind was squared against (stage 5).
// A kind with no row here fails the reconciliation test, so a new kind cannot
// slip in unsquared. "decisions" are short labels; the full entries live in
// docs/decision-log.md and qa/screen/notes/decisions.md. An empty list means
// no log entry bears on the kind (the fault stands as is).
export const SQUARED = {
  'truth-feed': [], 'truth-line': ['2026-11-01 positioning lines'], 'truth-station': ['2026-11-01 GTFS service'], 'truth-order': ['2026-11-06 ordering'], 'truth-drawn': ['2026-11-06 overview'], 'truth-bus': ['2026-12-04 83L/83D', '2026-11-05 families'],
  'truth-colour': ['2026-11-01 ink rule'], 'colour-ground': ['2026-11-01 casing', '2026-11-05 faint infrequent'], 'colour-close': ['2026-11-01 hues'], 'feed-doubt': [],
  'shape-direction': [], 'shape-join': ['2026-12-06 junctions'], 'shape-jump': [], 'shape-kept': ['2026-11-28 no-contradiction'], 'shape-loop': ['2026-11-28 no-contradiction'], 'shape-off': [], 'shape-rail': ['2026-11-06 shapes'], 'shape-side': ['2026-11-06 slots'],
  'relation-crossing': ['2026-11-06 slots'], 'relation-position': ['2026-12-04 station reach'],
  'steady-presence': [], 'steady-style': ['2026-11-05 tiers'],
  'label-covered': ['2026-11-06 no-cover'], 'label-cut': ['2026-11-17 static'], 'label-faint': ['2026-11-06 4.5:1 labels'], 'label-far': [], 'label-overlap': [], 'label-under-control': ['2026-12-11 key clamp'],
  'name-missing': [], 'names-uneven': ['2026-11-06 letters'], 'spacing-off': ['2026-11-05 lists'], 'transfer-false': ['2026-11-05 stop lines'],
  'line-gap': [], 'line-wobble': [], 'mark-covered': [], 'mark-off-line': [], 'number-rotated': ['2026-11-06 no bus numbers'], 'number-sparse': ['2026-11-06 no bus numbers'],
  'bundle-flip': ['2026-11-06 slots'], 'bundle-join': ['2026-11-06 slots'], 'chrome-covers': [], 'chrome-faint': [], 'end-detached': ['2026-12-04 last stop']
};
