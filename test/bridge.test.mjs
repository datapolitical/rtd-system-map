// The #519 bridge mockups: crossings are found geometrically (scripts/lib/sheets.mjs,
// bridgeCrossings) and drawn only under ?bridge= (public/js/sheets/style.js). Synthetic
// paths in a sheet's pixels; no place, route or street is named by the rule.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bridgeCrossings, busWide, SIZES, SHEETS } from '../scripts/lib/sheets.mjs';
import { sheetStyle } from '../public/js/sheets/style.js';

const sheet = SHEETS[3]; // zoom 14
const bus = (path, cls = 'c15') => [{ path, cls }];
const rail = (...paths) => [{ route: 'X', color: '#ff0000', paths }];

test('a bus street crossing rail gets one span across the tracks, with end ticks', () => {
  const [crossing] = bridgeCrossings(bus([[0, 50], [100, 50]]), rail([[50, 0], [50, 100]]), sheet);
  assert.ok(crossing);
  // Across the rail's rim each way, and clear of it: wider than the rail line, narrower than the street.
  assert.ok(crossing.path[0][0] < 45 && crossing.path.at(-1)[0] > 55);
  // Audit F4: the span ends just past the rail rim (half width + gap + 0.5 air), so the
  // ground between bus ink and rail ink at a crossing is the rail rim alone, not rim + margin.
  const rimReach = 50 - (5.6 / 2 + 2 + 0.5); // sheet 3: rail 5.6, gap 2 (SIZES in sheets.mjs)
  assert.ok(Math.abs(crossing.path[0][0] - rimReach) < 0.6, `span starts at the rim reach, got ${crossing.path[0][0]}`);
  assert.ok(Math.abs(crossing.path.at(-1)[0] - (100 - rimReach)) < 0.6, `span ends at the rim reach, got ${crossing.path.at(-1)[0]}`);
  assert.ok(crossing.path[0][0] > 25 && crossing.path.at(-1)[0] < 75);
  assert.equal(crossing.ticks.length, 2);
  // Each tick runs square across the bus street (here vertical) at a span end.
  for (const tick of crossing.ticks) {
    assert.ok(Math.abs(tick[0][0] - tick[1][0]) < 0.01);
    assert.ok(Math.abs(tick[1][1] - tick[0][1]) > busWide('c15', sheet), 'the tick at least spans the street, to the casing edge');
  }
});

// Audit F3 (#541): a tick caps the bridge casing exactly — wide/2 + the casing each side,
// never past it — so at a pack (I-25 E/T/R) it cannot stab across the pack lines; and a
// span running to the street's own end has no bridge end to cap on that side.
test('ticks run only to the casing edge, and not at a terminal end', () => {
  const pack = rail([[45, 0], [45, 100]], [[55, 0], [55, 100]], [[65, 0], [65, 100]]);
  const [crossing] = bridgeCrossings(bus([[0, 50], [115, 50]]), pack, sheet);
  assert.equal(crossing.ticks.length, 2);
  const casingEdge = busWide('c15', sheet) + 2 * SIZES.bridgeCasing[sheet.id];
  for (const tick of crossing.ticks) assert.ok(Math.abs(Math.abs(tick[1][1] - tick[0][1]) - casingEdge) < 0.01, `tick ${tick} is not exactly the casing width`);
  const [ending] = bridgeCrossings(bus([[0, 50], [55, 50]]), rail([[55, 0], [55, 100]]), sheet);
  assert.equal(ending.terminal, true);
  assert.equal(ending.ticks.length, 1, 'the end where the street itself ends gets no tick');
});

test('a bus street running beside or along rail is not a crossing', () => {
  assert.deepEqual(bridgeCrossings(bus([[0, 50], [100, 50]]), rail([[0, 55], [100, 55]]), sheet), []);
  // Shallower than 20 degrees: a mere meeting, not a bridge.
  const shallow = [[0, 0], [100, 18]];
  assert.deepEqual(bridgeCrossings(bus([[0, 50], [100, 50]]), rail(shallow.map(([x, y]) => [x, y + 32])), sheet), []);
});

test('lines of one pack chain into a single span over the whole pack', () => {
  const pack = rail([[40, 0], [40, 100]], [[55, 0], [55, 100]], [[70, 0], [70, 100]]);
  const crossings = bridgeCrossings(bus([[0, 50], [115, 50]]), pack, sheet);
  assert.equal(crossings.length, 1);
  assert.ok(crossings[0].path[0][0] < 40 && crossings[0].path.at(-1)[0] > 70);
});

test('two corridors far apart on one street stay two spans', () => {
  const crossings = bridgeCrossings(bus([[0, 50], [300, 50]]), rail([[50, 0], [50, 100]], [[250, 0], [250, 100]]), sheet);
  assert.equal(crossings.length, 2);
});

test('pieces of one street meeting on the tracks join into the one span across', () => {
  const pieces = [
    { path: [[0, 50], [60, 50]], cls: 'c30' },
    { path: [[60, 50], [110, 50]], cls: 'c15' },
  ];
  const crossings = bridgeCrossings(pieces, rail([[60, 0], [60, 100]]), sheet);
  assert.equal(crossings.length, 1);
  assert.ok(crossings[0].path[0][0] < 60 && crossings[0].path.at(-1)[0] > 60);
  // The junction on the tracks is not the street's end: a through crossing stays a pass-under.
  assert.equal(crossings[0].terminal, false);
});

// A bus street that ends on the rail it meets arrives at its station there; the #519 `under`
// halo would erase that last approach and leave the line short of the station's mark (#586).
// Mark a span that runs to a street's own end so the page can tell the two apart.
test('a span running to the street\'s end is marked terminal; a through crossing is not', () => {
  const [through] = bridgeCrossings(bus([[0, 50], [100, 50]]), rail([[50, 0], [50, 100]]), sheet);
  assert.equal(through.terminal, false);
  for (const path of [[[0, 50], [50, 50]], [[50, 50], [100, 50]]]) {
    const [ending] = bridgeCrossings(bus(path), rail([[50, 0], [50, 100]]), sheet);
    assert.ok(ending, 'the street still gets its span across the rail');
    assert.equal(ending.terminal, true, 'a span reaching either end of the street is terminal');
  }
});

test('the default under halo skips terminal spans but the over/tick mockups still draw them', () => {
  const filter = (bridge) => sheetStyle('light', [], [], { continuous: true, only: [3], bridge }).layers.find((l) => l.id === 'bridge-under-3')?.filter;
  assert.ok(JSON.stringify(filter('under')).includes('terminal'), 'the under halo leaves terminal approaches alone');
  // Chris, 2026-12-15: no margin around rail lines with buses under them — the halo is the
  // bus street's own 1.6 rim, not a wide ground margin (was +5) around the tracks.
  const halo = sheetStyle('light', [], [], { continuous: true, only: [3], bridge: 'under' }).layers.find((l) => l.id === 'bridge-under-3');
  assert.ok(JSON.stringify(halo.paint['line-width']).includes('1.6'), 'the under halo adds only the bus rim, no extra margin');
  // Audit F4: a round cap ran half the halo width past the span end, stacking a second
  // ground band on the rail rim (~8.7 CSS px between bus ink and rail ink at Decatur–Federal).
  assert.equal(halo.layout['line-cap'], 'butt', 'the under halo ends square at the span end, not round past it');
  assert.ok(!JSON.stringify(halo.paint['line-width']).includes(',5]'), 'the old +5 margin is gone');
  // Over and tick are reference mockups: there the street is drawn over the rail, on to its
  // station's mark, so a terminal span is exactly what they need.
  const ids = (bridge) => sheetStyle('light', [], [], { continuous: true, only: [3], bridge }).layers.map((l) => l.id);
  assert.ok(ids('over').includes('bridge-over-3'));
  assert.ok(ids('tick').includes('bridge-over-3'));
});

test('off draws exactly no bridge layers; under (the default), over and tick add theirs in order', () => {
  const ids = (bridge) => sheetStyle('light', [], [], { continuous: true, only: [3], bridge }).layers.map((l) => l.id);
  const byDefault = sheetStyle('light', [], [], { continuous: true, only: [2] }).layers.map((l) => l.id);
  assert.ok(byDefault.includes('bridge-under-2'), 'default drawing must pass buses under rail from the zoom-12 sheet up');
  const off = ids('off');
  assert.ok(!off.some((id) => id.startsWith('bridge')));
  const under = ids('under');
  const at = under.indexOf('bridge-under-3');
  assert.ok(at > under.indexOf('bus-spine-3') && at < under.indexOf('rail-rim-3') && at < under.indexOf('rail-3'));
  // Under puts rail over the express too: its redraw still draws (so its solid spine shows
  // away from crossings) but before the halo and the rail, not over them.
  assert.ok(under.indexOf('bus-over-3') < at && at < under.indexOf('rail-3'));
  const over = ids('over');
  assert.ok(over.indexOf('bridge-casing-3') > over.indexOf('rail-3'));
  assert.ok(over.indexOf('bridge-over-3') > over.indexOf('bridge-casing-3'));
  assert.ok(over.indexOf('bridge-over-3') < over.indexOf('station-3'));
  assert.ok(!over.some((id) => id.startsWith('bridge-tick')));
  const tick = ids('tick');
  assert.ok(tick.includes('bridge-tick-3'));
  assert.ok(tick.indexOf('bridge-tick-3') > tick.indexOf('bridge-over-3'));
});

test('a piece ending on the rail where another piece carries on is not terminal', () => {
  const pieces = [{ path: [[0, 50], [60, 50]], cls: 'c15' }, { path: [[60, 50], [110, 50]], cls: 'c15' }];
  const spans = bridgeCrossings(pieces, rail([[55, 0], [55, 100]]), sheet);
  assert.ok(spans.length >= 1);
  for (const s of spans) assert.equal(s.terminal, false, 'a through street split at a junction keeps its halo');
});

test('a closed street crossing the rail near its closing point is not terminal', () => {
  const loop = [{ path: [[60, 50], [110, 50], [110, 100], [0, 100], [0, 50], [60, 50]], cls: 'c15' }];
  const spans = bridgeCrossings(loop, rail([[55, 0], [55, 150]]), sheet);
  assert.ok(spans.length >= 1);
  for (const s of spans) assert.equal(s.terminal, false);
});
