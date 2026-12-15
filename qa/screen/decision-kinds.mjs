// Which decisions each finding kind was squared against (stage 5, notes/decisions.md).
//
// One row per kind the screen checks can raise. A kind with no row fails stage5.test.mjs, so a new kind
// cannot slip in unsquared; a row for a kind no check raises fails it too.
//   decisions  the docs/decision-log.md entries (date + a few words) or style-code reasons that bear on the kind;
//              [] means a search of the log found none, and the fault stands as the check reports it.
//   outcome    'modelled'  the decision makes it not a fault; the check models the decision (a test pins it)
//              'breaks'    the decision exists and the map breaks it; the finding's text cites `cite`
//              'stands'    nothing in the log settles it; no change
//   cite       (outcome 'breaks') the sentence added to the finding's text.
// A decision the log later reverses is not listed: the latest entry on a subject wins.
const D = {
  rail: '2026-11-01 rail keeps its official colours as fills with a darker same-hue outline; 2026-11-12 pale ones cased in the light',
  gtfs: '2026-11-01 station service comes from GTFS',
  noName: '2026-11-06 no name covers a line',
  shared: '2026-11-06 shared track: each pair of lines keeps its sides',
  street: '2026-11-15 no route is drawn on a street it does not take',
  guide: '2026-12-06 bus strokes are not moved off a route\'s own RTD guide',
  coarse: '2026-11-28 zoomed-out drawings must not contradict closer ones',
  static: '2026-11-17 panning at a given zoom leaves the drawing static',
  numbers: '2026-11-10 the map shows which bus route is which without a tap (reverses 2026-11-06 numbers off)',
  yields: '2026-12-11 only text yields: a route number drops before it covers a name',
  key: '2026-11-25 the stop-group key shows whenever a lettered stop is in view',
  framed: '2026-11-15 a picked route is framed whole',
  name: '2026-12-09 a station name is judged as its whole label',
  nearName: '2026-11-07 station names sit within 1.4 em of their station',
};
const stands = (...decisions) => ({ decisions, outcome: 'stands' });
const breaks = (cite, ...decisions) => ({ decisions, outcome: 'breaks', cite });
const modelled = (...decisions) => ({ decisions, outcome: 'modelled' });

export const SQUARED = {
  // truth (the network against RTD's feed)
  'truth-feed': stands(),
  'truth-line': modelled('2026-11-01 a one-way line that stops only where other lines stop is not drawn (the D trips are positioning trains)'),
  'truth-station': breaks(`Decision ${D.gtfs}.`, D.gtfs),
  'truth-order': stands(),
  'truth-drawn': stands(),
  'truth-bus': stands('2026-12-04 route 83 is two lines, 83L and 83D (each is drawn)'),
  'truth-colour': modelled(D.rail, 'style.js railInk: a colour is darkened only up to LIGHT_SHADE_MOST, else kept and cased'),
  // colour
  'colour-ground': modelled(D.rail, '2026-11-12 three bus steps below rail\'s contrast (bus lines stay a note, text cites it)'),
  'colour-close': breaks('Decision 2026-11-01: rail keeps RTD\'s colours as fills so that lines are not turned the same colour; two lines this close defeat that.', '2026-11-01 rail keeps its official colours (darkened fills turned two lines the same brown)'),
  'feed-doubt': stands(),
  // shape
  'shape-direction': breaks(`Decision ${D.street}; ${D.guide}.`, D.street, D.guide),
  'shape-join': stands('2026-12-06 joins between nearby bus-street ends are preserved'),
  'shape-jump': stands(),
  'shape-kept': breaks(`Decision ${D.coarse}.`, D.coarse),
  'shape-loop': breaks(`Decision ${D.coarse}.`, D.coarse),
  'shape-off': breaks(`Decision ${D.street}; ${D.guide}.`, D.street, D.guide),
  'shape-rail': stands('2026-11-06 reading right comes before matching the survey (rail is nudged by rule)'),
  'shape-side': breaks(`Decision ${D.shared}.`, D.shared),
  // relations
  'relation-crossing': breaks(`Decision ${D.shared}; 2026-11-01 shared track is ordered by place so lines no longer cross where one joins or leaves.`, D.shared),
  'relation-position': stands(),
  'bundle-flip': breaks(`Decision ${D.shared}.`, D.shared),
  'bundle-join': stands(D.shared),
  'bundle-gap': stands(D.shared),
  'transfer-false': stands(),
  'spacing-off': stands(),
  // steady
  'steady-presence': stands('2026-11-06 every mark earns its place (names thin out on purpose at the overview)'),
  'steady-style': modelled('2026-11-12 the opening sheet draws the quiet bus step as a hairline in a fainter grey', '2026-12-10 the overview draws a frequent bus street solid and the pale band returns from sheet 2'),
  // labels
  'label-covered': breaks(`Decision ${D.noName}.`, D.noName),
  'label-cut': stands(D.static),
  'label-faint': breaks('Decision 2026-11-06 light-theme labels are darkened to 4.5:1.', '2026-11-06 light-theme labels are darkened to 4.5:1'),
  'label-far': breaks(`Decision ${D.nearName}.`, D.nearName),
  'label-overlap': stands(),
  'label-jump': stands(D.name),
  'label-under-control': stands('2026-12-11 stop-group key fully on screen (the key, not names, is what that entry keeps clear of the controls)'),
  'name-missing': stands(),
  'names-uneven': stands(D.name),
  // lines and marks
  'line-gap': stands(),
  'line-wobble': stands('2026-11-12 a bend smaller than a line is wide is drawn straight'),
  'mark-covered': stands(),
  'mark-off-line': stands(),
  'end-detached': stands('2026-11-10 a rail line ends at the mark of the station it ends at', '2026-12-04 bus lines carry no end mark'),
  'chrome-covers': stands(),
  'control-unnamed': stands(),
  'thumb-reach': stands(),
  'trace-wrong': stands(),
  'chrome-faint': stands(),
  // numbers
  'number-rotated': stands(D.numbers, D.yields),
  'number-sparse': stands(D.numbers, D.yields),
  // arrival and phone checks
  'arrival-differs': breaks(`Decision ${D.static}.`, D.static),
  'clutter-jump': stands(),
  'gap-thin': stands(),
  'ink-thin': stands(),
  'key-mismatch': stands(D.key),
  'select-fit': breaks(`Decision ${D.framed}.`, D.framed),
  'target-small': stands('2026-11-17 a 44 px sun/moon button; 2026-12-05 stop rings have a 44 px hit area'),
};

/** Put the decision a kind was squared against on a finding: `decisions` always, the citation in the text when the map breaks one. */
export function citeDecision(f) {
  const row = SQUARED[f.kind];
  if (!row) return f;
  f.decisions = row.decisions;
  if (row.outcome === 'breaks' && row.cite && !String(f.text).includes(row.cite)) f.text = `${f.text} ${row.cite}`;
  return f;
}
