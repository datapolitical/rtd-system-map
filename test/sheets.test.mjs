// The sheets' drawing rules (scripts/lib/sheets.mjs), on small made-up networks.
import test from 'node:test';
import assert from 'node:assert/strict';
// style.js gives some paint values per feature with the same value either way (SAME), so MapLibre
// shares GL programs; this reads the value inside.
const plain = (v) => (Array.isArray(v) && v[0] === 'case' && JSON.stringify(v[1]) === '["==",["geometry-type"],"Nothing"]' && JSON.stringify(v[2]) === JSON.stringify(v[3]) ? v[2] : v);
import { SHEETS, SIZES, toPx, toLonLat, length, resample, rounded, chained, railLines, stationMarks, letters, names, strayed, strayBy, nearer, busStreets, halls,  nearest, drawSheet, inkOn, shortened, noded, pruned, unlooped, squared, unjogged, evened, straightened, labelSide, labelFeasibleSides, filleted, arced, labelRuns, stopRings, freeRoutes, inOrder, termini, busWide, unslivered, expressRoutes, isExpress, airportRoutes, districtShape, sheetExtent, wholeFrame, crossingX, namePriors, listPriors, railKeepout, sheetAt, signChips, chipExtent } from '../scripts/lib/sheets.mjs';
import { LOWEST } from '../public/js/sheets/style.js';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { writeSheets } from '../scripts/sheets.mjs';

const line = (properties, coordinates) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } });
const point = (properties, coordinates) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates } });
const all = (features) => ({ type: 'FeatureCollection', features });
const sheet = SHEETS.find((s) => s.id === 2);
// A place on the sheet, `x` and `y` pixels from a corner of it.
const origin = toPx([-105, 39.75], sheet.zoom);
const at = (x, y) => toLonLat([origin[0] + x, origin[1] + y], sheet.zoom);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test('pixels and lon/lat turn into each other', () => {
  const p = toLonLat(toPx([-104.99, 39.74], 14), 14);
  assert.ok(Math.abs(p[0] + 104.99) < 1e-9 && Math.abs(p[1] - 39.74) < 1e-9);
});

test('pieces in any order and direction join into one path', () => {
  const runs = chained([[[20, 0], [30, 0]], [[10, 0], [0, 0]], [[10, 0], [20, 0]]]);
  assert.equal(runs.length, 1);
  assert.equal(length(runs[0]), 30);
});

test('a rail line is one whole path however its pieces come, and two lines on one track sit side by side', () => {
  const rail = (route, slot, coords) => line({ mode: 'rail', route, color: '#57C1E9', slot }, coords);
  const routes = all([
    rail('A', 0.5, [at(100, 0), at(200, 0)]),
    rail('A', 0.5, [at(100, 0), at(0, 0)].reverse()),
    rail('B', -0.5, [at(0, 0), at(200, 0)]),
    // A short break in the data is bridged.
    rail('A', 0.5, [at(205, 0), at(300, 0)]),
  ]);
  const [a, b] = railLines(routes, sheet);
  assert.equal(a.paths.length, 1);
  assert.ok(Math.abs(length(a.paths[0]) - 300) < 2);
  const pitch = SIZES.rail[sheet.id] + SIZES.gap[sheet.id];
  const apart = a.paths[0][0][1] - b.paths[0][0][1];
  assert.ok(Math.abs(Math.abs(apart) - pitch) < 0.2, `lines are ${apart} apart, want ${pitch}`);
});

test('lines on one track stay a pitch apart up to the fork where one goes another way', () => {
  // A and B share 60 pixels of track (about one rounding reach), then A turns hard
  // and B carries straight on: B used to pull away from A well before the fork.
  const rail = (route, slot, coords) => line({ mode: 'rail', route, color: '#57C1E9', slot }, coords);
  const routes = all([
    rail('A', -0.5, [at(0, 0), at(60, 0)]),
    rail('B', 0.5, [at(0, 0), at(60, 0)]),
    rail('A', 0, [at(60, 0), at(120, 45)]),
    rail('B', 0, [at(60, 0), at(200, 0)]),
  ]);
  const [a, b] = railLines(routes, sheet);
  const pitch = SIZES.rail[sheet.id] + SIZES.gap[sheet.id];
  for (const x of [10, 20, 30, 40]) {
    const p = nearest(a.paths[0], [origin[0] + x, origin[1]]).at;
    const d = Math.min(...b.paths.map((q) => nearest(q, p).d));
    assert.ok(Math.abs(d - pitch) < 0.15 * pitch, `${x} px along, the lines are ${d.toFixed(2)} apart, want ${pitch}`);
  }
});

test('a piece run the other way keeps its side of the track', () => {
  const rail = (slot, coords) => line({ mode: 'rail', route: 'A', color: '#57C1E9', slot }, coords);
  // Second piece runs right to left with the opposite slot: the same side on the ground.
  const [a] = railLines(all([rail(1, [at(0, 0), at(100, 0)]), rail(-1, [at(200, 0), at(100, 0)])]), sheet);
  const ys = resample(a.paths[0], 5).map((p) => p[1] - origin[1]);
  assert.ok(Math.max(...ys) - Math.min(...ys) < 0.5, 'the line does not swap sides');
});

test('a station is one bar across the lines that stop there, and a far line listed by mistake is left out', () => {
  const rail = (route, slot, y) => line({ mode: 'rail', route, color: '#57C1E9', slot }, [at(0, y), at(300, y)]);
  const lines = railLines(all([rail('A', 0.5, 0), rail('B', -0.5, 0), rail('C', 0, 200)]), sheet);
  const marks = stationMarks(all([point({ id: 1, name: 'Mill', served: true, lines: 'A B C' }, at(150, 0))]), lines, sheet);
  assert.equal(marks.length, 1);
  assert.equal(marks[0].count, 2);
  // One pitch between the two centres, and half a pitch past each of them, so the
  // bar crosses both rails and not just reaches their centres (#206).
  assert.ok(Math.abs(marks[0].span - 2 * (SIZES.rail[sheet.id] + SIZES.gap[sheet.id])) < 0.5);
  assert.equal(marks[0].more.length, 0);
});

test('a bar crosses every line that stops there, and never reaches one that passes without stopping', () => {
  const rail = (route, slot) => line({ mode: 'rail', route, color: '#57C1E9', slot }, [at(0, 0), at(300, 0)]);
  const pitch = SIZES.rail[sheet.id] + SIZES.gap[sheet.id];
  const [railW, gapW] = [SIZES.rail[sheet.id], SIZES.gap[sheet.id]];
  const place = toPx(at(150, 0), sheet.zoom);
  // Three lines side by side all stop; D, less than a slot further out, passes through.
  const lines = railLines(all([rail('A', 0.5), rail('B', 0), rail('C', -0.5), rail('D', 1.45)]), sheet);
  const marks = stationMarks(all([point({ id: 1, name: 'Mill', served: true, lines: 'A B C' }, at(150, 0))]), lines, sheet);
  assert.equal(marks.length, 1);
  const [a, b] = marks[0].ends;
  for (const l of lines.filter((l) => ['A', 'B', 'C'].includes(l.route))) {
    const centre = nearest(l.paths[0], place).at;
    // The bar reaches past each stopping line's centre by more than half its rail.
    const toEnd = Math.min(dist(centre, a), dist(centre, b));
    assert.ok(toEnd > railW / 2 + gapW / 4 - 0.1, `${l.route} is crossed whole, ${toEnd.toFixed(2)} px from the nearer end`);
  }
  // D passes without stopping, so the bar stops short of its rail by half a gap.
  const d = nearest(lines.find((l) => l.route === 'D').paths[0], place).at;
  const toBar = Math.min(dist(d, a), dist(d, b));
  assert.ok(Math.abs(toBar - (railW / 2 + gapW / 2)) < 0.2, `the bar stops ${toBar.toFixed(2)} px from the passing line's centre, want ${railW / 2 + gapW / 2}`);
});

test('a passing line right beside the outer line cannot shorten the bar so it fails to cross its own line', () => {
  const rail = (route, slot) => line({ mode: 'rail', route, color: '#57C1E9', slot }, [at(0, 0), at(300, 0)]);
  const [railW, gapW] = [SIZES.rail[sheet.id], SIZES.gap[sheet.id]];
  const place = toPx(at(150, 0), sheet.zoom);
  // D passes a quarter-slot beyond A: stopping half a gap short of D would end the bar inside A.
  const lines = railLines(all([rail('A', 0.5), rail('B', 0), rail('D', 0.75)]), sheet);
  const marks = stationMarks(all([point({ id: 1, name: 'Mill', served: true, lines: 'A B' }, at(150, 0))]), lines, sheet);
  const [a, b] = marks[0].ends;
  const centre = nearest(lines.find((l) => l.route === 'A').paths[0], place).at;
  const toEnd = Math.min(dist(centre, a), dist(centre, b));
  assert.ok(toEnd >= railW / 2 + gapW / 4 - 0.1, `A is still crossed whole: ${toEnd.toFixed(2)} px from the nearer end`);
});

test('one line through a station keeps its dot, and the bar that grows is only across two or more', () => {
  const rail = (route, slot) => line({ mode: 'rail', route, color: '#57C1E9', slot }, [at(0, 0), at(300, 0)]);
  const lines = railLines(all([rail('A', 0)]), sheet);
  const marks = stationMarks(all([point({ id: 1, name: 'Mill', served: true, lines: 'A' }, at(150, 0))]), lines, sheet);
  assert.equal(marks.length, 1);
  assert.ok(marks[0].span < 0.5, 'a station on one line is a dot still');
});

test('a name sits clear of the lines and of other names', () => {
  const rail = line({ mode: 'rail', route: 'A', color: '#57C1E9', slot: 0 }, [at(0, 0), at(300, 0)]);
  const lines = railLines(all([rail]), sheet);
  const marks = stationMarks(all([
    point({ id: 1, name: 'Mill', served: true, lines: 'A', end: true }, at(100, 0)),
    point({ id: 2, name: 'Orchard', served: true, lines: 'A', end: true }, at(130, 0)),
  ]), lines, sheet);
  const set = names(marks, lines, [], sheet);
  assert.equal(set.length, 2);
  for (const n of set) assert.ok(n.box[3] < origin[1] - 2 || n.box[1] > origin[1] + 2, `${n.text} is off the line`);
  const [a, b] = set.map((n) => n.box);
  assert.ok(a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1], 'the two names do not touch');
});

test('a name that would reach across a phone is set where it reaches less (#947)', () => {
  const rail = line({ mode: 'rail', route: 'A', color: '#57C1E9', slot: 0 }, [at(-200, 0), at(200, 0)]);
  const lines = railLines(all([rail]), sheet);
  const marks = stationMarks(all([point({ id: 1, name: 'Jefferson CO Government-Golden', served: true, lines: 'A' }, at(0, 0))]), lines, sheet);
  const [n] = names(marks, lines, [], sheet);
  const far = Math.max(n.textBox[2] - n.at[0], n.at[0] - n.textBox[0]);
  assert.ok(far <= SIZES.nameReach, `the name reaches ${far.toFixed(1)} px from its station, past the ${SIZES.nameReach} px a phone keeps it inside`);
});

test('a station name carries the box of its words alone, inside its whole box (#947)', () => {
  const rail = line({ mode: 'rail', route: 'A', color: '#57C1E9', slot: 0 }, [at(-200, 0), at(200, 0)]);
  const drawn = drawSheet({ routes: all([rail]), stations: all([point({ id: 1, name: 'Union Station', served: true, lines: 'A', end: true }, at(0, 0))]), streets: all([]) }, sheet)
    .features.filter((f) => f.properties.kind === 'station' && f.properties.shape === 'name');
  assert.ok(drawn.length, 'the station is named');
  for (const f of drawn) {
    const bx = f.properties.bx.split(',').map(Number), tx = f.properties.tx.split(',').map(Number);
    assert.ok(tx[0] >= bx[0] && tx[1] >= bx[1] && tx[2] <= bx[2] && tx[3] <= bx[3], `the words ${tx} are inside the whole box ${bx}`);
  }
});

test('a name keeps the side the wider drawing gave it while it fits, and crosses once when it does not (#156)', () => {
  const rail = line({ mode: 'rail', route: 'A', color: '#57C1E9', slot: 0 }, [at(0, 0), at(300, 0)]);
  const lines = railLines(all([rail]), sheet);
  const marks = stationMarks(all([point({ id: 1, name: 'Mill', served: true, lines: 'A', end: true }, at(150, 0))]), lines, sheet);
  const fresh = names(marks, lines, [], sheet)[0];
  const other = ['left', 'right', 'bottom-left', 'top-left', 'bottom-right', 'top-right', 'top', 'bottom'].filter((a) => a !== fresh.anchor);
  // Every side that is clear of the line, by what a fresh placement would have chosen on its own.
  const clearSides = other.filter((a) => names(marks, lines, [], sheet, [], () => a)[0].anchor === a);
  assert.ok(clearSides.length > 0, 'some other side fits on open ground');
  for (const side of clearSides) {
    assert.equal(names(marks, lines, [], sheet, [], () => side)[0].anchor, side, `the wider drawing's ${side} is kept`);
  }
  // A side that sits on the rail does not fit: the name chooses afresh, once.
  const onRail = other.find((a) => !clearSides.includes(a));
  if (onRail) assert.equal(names(marks, lines, [], sheet, [], () => onRail)[0].anchor, fresh.anchor, `${onRail} sits on the line and is not kept`);
});

// Station marks by hand, `x`, `y` from `origin`: bars lying along x, 12 px long.
const barAt = (x, y, ending = []) => ({ ends: [[origin[0] + x - 6, origin[1] + y], [origin[0] + x + 6, origin[1] + y]], ending });
const handMark = (id, name, spots, more = {}) => {
  const bars = spots.map(([x, y]) => barAt(x, y));
  return { id, name, lines: 'A', count: 1, hub: false, end: false, ends: bars[0].ends, more: bars.slice(1).map((b) => b.ends), bars, ...more };
};
const sideNames = ['left', 'right', 'bottom-left', 'top-left', 'bottom-right', 'top-right', 'top', 'bottom'];
const crosses = (box, y) => box[1] < origin[1] + y && box[3] > origin[1] + y;
const streetAlong = (y, x0, x1, routes = '5') => ({ cls: 'c15', routes, path: [[origin[0] + x0, origin[1] + y], [origin[0] + x1, origin[1] + y]] });
const nameKeys = (set) => set.map((n) => `${n.mark.id}.${n.barIndex}`).sort();
const pickMoves = (set) => set.flatMap((n) => n.alts.flatMap((a) => a.routes.map((r) => `${n.mark.id}.${n.barIndex}:${r}`)));

test('a side is not kept on a drawn bus street, so no pick moves a name that stood still (#156)', () => {
  const marks = [handMark(1, 'Mill', [[0, 0]], { end: true })];
  const [fresh] = names(marks, [], [], sheet);
  // A side that stands wholly above the station, and a street through it that the fresh place is clear of.
  const [side] = ['bottom', 'bottom-left', 'bottom-right'].filter((a) => a !== fresh.anchor);
  const [clear] = names(marks, [], [], sheet, [], () => side);
  assert.equal(clear.anchor, side, 'on open ground the side is kept');
  const y = (clear.box[1] + clear.box[3]) / 2 - origin[1];
  // One street through it: the name keeps the side only by standing clear of the street.
  const [past] = names(marks, [], [], sheet, [streetAlong(y, -150, 150)], () => side);
  assert.ok(!crosses(past.box, y), 'the name is off the street');
  // Streets at every distance on that side: none of its places is clear, so the side is given up.
  const streets = Array.from({ length: 16 }, (_, i) => streetAlong(-8 - 6 * i, -150, 150));
  const [plain] = names(marks, [], [], sheet, streets);
  const [kept] = names(marks, [], [], sheet, streets, () => side);
  assert.deepEqual([kept.anchor, kept.box], [plain.anchor, plain.box], 'it stands where it would with no side to keep');
  assert.deepEqual(pickMoves([kept]), pickMoves([plain]));
});

test('a side is not kept where a bus street comes under it before the next drawing (#156)', () => {
  const marks = [handMark(1, 'Yale', [[0, 0]], { end: true })];
  const [fresh] = names(marks, [], [], sheet);
  const [side] = ['left', 'right'].filter((a) => a !== fresh.anchor);
  const [open] = names(marks, [], [], sheet, [], () => side);
  assert.equal(open.anchor, side, 'on open ground the side is kept');
  // A street between the station and the name, clear of it at the drawing's own zoom. Zooming in,
  // the street spreads from the station and the name does not, so the street runs into the name.
  const near = (side === 'left' ? open.box[0] : open.box[2]) - origin[0];
  const x = near - Math.sign(near) * 4;
  assert.ok(Math.abs(x) < Math.abs(near) && Math.abs(2 * x) > Math.abs(near), 'the street starts short of the name and reaches it');
  const streets = [{ cls: 'c15', routes: '46', path: [[origin[0] + x, origin[1] - 400], [origin[0] + x, origin[1] + 400]] }];
  const run = (name, spread) => name.box[0] - origin[0] < x * spread && name.box[2] - origin[0] > x * spread;
  const zooms = [1, 1.25, 1.5, 1.75, 2];
  assert.ok(!run(open, 1) && zooms.some((z) => run(open, z)), 'the open-ground place is clear at first and not later');
  const [plain] = names(marks, [], [], sheet, streets);
  const [got] = names(marks, [], [], sheet, streets, () => side);
  for (const z of zooms) assert.ok(!run(got, z) || run(plain, z), `at ${z} times the name has no street the plain place is clear of`);
});

test('a kept side never costs a name, a bus street or a pick move the plain drawing is clear of (#156)', () => {
  // Stations crowded among bus streets, every station asked to keep every side in turn.
  const marks = [
    handMark(1, 'Mill Street', [[0, 0]], { end: true }), handMark(2, 'Orchard Avenue', [[70, 22]]), handMark(3, 'Garden Center', [[-60, 26]]),
    handMark(4, 'Foundry', [[12, 48]]), handMark(5, 'Depot Junction', [[-25, -34]]),
  ];
  const streets = [streetAlong(-58, -200, 200, '5 9'), streetAlong(72, -200, 200, '11'), { cls: 'c30', routes: '24', path: [[origin[0] + 108, origin[1] - 200], [origin[0] + 108, origin[1] + 200]] }];
  const plain = names(marks, [], [], sheet, streets);
  const onStreet = (n) => streets.filter((st) => st.path[0][1] === st.path[1][1]
    ? crosses(n.box, st.path[0][1] - origin[1]) : n.box[0] < st.path[0][0] && n.box[2] > st.path[0][0]).map((st) => st.routes);
  let kept = 0;
  for (const first of sideNames) for (const rest of sideNames) {
    const got = names(marks, [], [], sheet, streets, (m) => (m.id === 1 ? first : rest));
    for (const key of nameKeys(plain)) assert.ok(nameKeys(got).includes(key), `${first}/${rest}: name ${key} is still drawn`);
    for (const n of got) {
      const was = plain.find((o) => o.mark === n.mark);
      if (was) for (const routes of onStreet(n)) assert.ok(onStreet(was).includes(routes), `${first}/${rest}: ${n.mark.name} is not put on route ${routes}`);
    }
    for (const move of pickMoves(got)) assert.ok(pickMoves(plain).includes(move), `${first}/${rest}: ${move} is a new pick move`);
    kept += got.filter((n) => n.kept && n.anchor !== plain.find((o) => o.mark === n.mark)?.anchor).length;
  }
  assert.ok(kept > 20, `sides are still kept where that costs nothing (${kept})`);
});

test('a kept side never takes the room another station\'s name needs (#156)', () => {
  const marks = [handMark(1, 'Mill Street', [[0, 0]], { end: true }), handMark(2, 'Orchard Avenue', [[-32, -9]]), handMark(3, 'Garden Center', [[-9, -2]])];
  const plain = names(marks, [], [], sheet);
  assert.equal(plain.length, 3);
  const asked = { 1: 'bottom-left', 2: 'left', 3: 'bottom-left' };
  const got = names(marks, [], [], sheet, [], (m) => asked[m.id]);
  assert.deepEqual(nameKeys(got), nameKeys(plain), 'every name the plain drawing has is drawn');
});

test('at a station of two bars a kept side never takes the name from beside the other bar (#156)', () => {
  const gap = (box, [x, y]) => Math.hypot(Math.max(box[0] - origin[0] - x, 0, origin[0] + x - box[2]), Math.max(box[1] - origin[1] - y, 0, origin[1] + y - box[3]));
  let held = 0;
  for (const second of [[-50, -12], [50, -12], [-50, 14], [50, 14], [0, -40], [0, 40]]) {
    const marks = [handMark(1, 'Union Station', [[0, 0], second], { end: true })];
    const [plain] = names(marks, [], [], sheet);
    if (gap(plain.box, second) > SIZES.nameBarNear) continue;
    for (const side of sideNames) {
      const [got] = names(marks, [], [], sheet, [], () => side);
      assert.ok(gap(got.box, second) <= gap(plain.box, second) + SIZES.nameBarSlack, `${second} asked ${side}: the name stays by the other bar`);
      if (got.anchor !== side) held++;
    }
  }
  assert.ok(held > 0, 'some side was given up for the other bar');
});

// A one-bar station asked to keep the side opposite the fresh place, in two kinds of street
// trouble (#511): a short street through that place and ending before a place 2.8 times as
// far out would stand, so the near places on the kept side are on the street and only the
// far one is clear of it; or one long street between the bar and the kept place itself.
const farKeptSide = (mode) => {
  const marks = [handMark(1, 'Mill', [[0, 0]], { end: true })];
  const [fresh] = names(marks, [], [], sheet);
  const [side] = ['left', 'right'].filter((a) => a !== fresh.anchor);
  const dir = side === 'left' ? 1 : -1;
  const [open] = names(marks, [], [], sheet, [], () => side);
  assert.equal(open.anchor, side, 'on open ground the side is kept');
  const edge = (side === 'left' ? open.box[0] : open.box[2]) - origin[0];
  assert.ok(Math.abs(edge) > 12, `the open place stands beside the bar, at ${edge.toFixed(1)} px`);
  const y = (open.box[1] + open.box[3]) / 2;
  // A short street just inside the open place: the near places on the kept side sit on it (or
  // have it come under them as the drawing spreads), and only a place 2.8 times as far out
  // stays clear of it for as long as the drawing is on screen.
  const through = [edge + dir, edge + dir * 2.5].map((x) => origin[0] + x);
  const near = { cls: 'c15', routes: '5', path: [[Math.min(...through), y], [Math.max(...through), y]] };
  // Or, with no street through the kept place, one long street between the bar and that place.
  const acrossStreet = { cls: 'c60', routes: '9', path: [[origin[0] + dir * 10, origin[1] - 400], [origin[0] + dir * 10, origin[1] + 400]] };
  return { marks, side, streets: mode === 'across' ? [acrossStreet] : [near] };
};

test('at a station of one bar a kept side is given up rather than float far from the bar (#511)', () => {
  const { marks, side, streets } = farKeptSide('far');
  const [plain] = names(marks, [], [], sheet, streets);
  const [got] = names(marks, [], [], sheet, streets, () => side);
  assert.deepEqual([got.anchor, got.box], [plain.anchor, plain.box], 'the far place on the kept side is not taken');
});

test('a kept side is given up where a drawn street lies between the name and its bar (#511)', () => {
  const { marks, side, streets } = farKeptSide('across');
  const [plain] = names(marks, [], [], sheet, streets);
  const [got] = names(marks, [], [], sheet, streets, () => side);
  assert.deepEqual([got.anchor, got.box], [plain.anchor, plain.box], 'the name is not kept across the street from its bar');
});

test('namePriors reads the wider drawing: a station name\'s side, nearest its own bar, never a picked route\'s second place', () => {
  const wider = { zoom: 11, features: [
    { type: 'Feature', properties: { kind: 'station', shape: 'name', id: 7, anchor: 'right' }, geometry: { type: 'Point', coordinates: toLonLat([100, 100], 11) } },
    { type: 'Feature', properties: { kind: 'station', shape: 'name', id: 7, anchor: 'left', alt: '|5|' }, geometry: { type: 'Point', coordinates: toLonLat([100, 100], 11) } },
    { type: 'Feature', properties: { kind: 'station', shape: 'name', id: 8, anchor: 'top' }, geometry: { type: 'Point', coordinates: toLonLat([100, 100], 11) } },
  ] };
  const prior = namePriors(wider, 12);
  const mid = toPx(toLonLat([100, 100], 11), 12);
  assert.equal(prior({ id: 7 }, mid), 'right');
  assert.equal(prior({ id: 9 }, mid), null, 'a station the wider drawing did not name');
  assert.equal(prior({ id: 7 }, [mid[0] + 500, mid[1]]), null, 'a bar far from the old name is another bar');
});

test('namePriors keeps a rail pick\'s platform name and the ordinary name apart (#156)', () => {
  const name = (anchor, tag = {}) => ({ type: 'Feature', properties: { kind: 'station', shape: 'name', id: 7, anchor, ...tag }, geometry: { type: 'Point', coordinates: toLonLat([100, 100], 11) } });
  const mid = toPx(toLonLat([100, 100], 11), 12);
  const both = namePriors({ zoom: 11, features: [name('right', { railUnder: '|A|' }), name('left', { railAlt: '|A|' })] }, 12);
  assert.equal(both({ id: 7 }, mid), 'right');
  assert.equal(both({ id: 7 }, mid, true), 'left');
  assert.equal(namePriors({ zoom: 11, features: [name('right')] }, 12)({ id: 7 }, mid, true), null, 'no platform name on the wider drawing to take a side from');
  assert.equal(namePriors({ zoom: 11, features: [name('left', { railAlt: '|A|' })] }, 12)({ id: 7 }, mid), null);
});

test('listPriors reads the wider drawing\'s route-list and street-name anchors at this zoom (#331)', () => {
  const wider = { zoom: 11, features: [
    line({ kind: 'bus-label', label: '0, 1' }, [toLonLat([100, 100], 11), toLonLat([140, 100], 11)]),
    point({ kind: 'bus-stack', label: '0,\n1' }, toLonLat([200, 100], 11)),
    line({ kind: 'bus-street', label: 'Colfax Ave' }, [toLonLat([300, 100], 11), toLonLat([340, 100], 11)]),
  ] };
  const prior = listPriors(wider, 12);
  const at = (x) => toPx(toLonLat([x, 100], 11), 12);
  const near = (got, want) => got.length === want.length && got.every((p, i) => dist(p, want[i]) < 0.05);
  // A bus list's anchor is its stretch's middle; a stack's is its point; a street's its stretch's middle.
  assert.ok(near(prior.get('0 1'), [at(120), at(200)]), 'the label and the stack are one identity, both anchors kept');
  assert.ok(near(prior.get('Ave Colfax'), [at(320)]), 'a street name is keyed as labelRuns keys its run');
});

test('a shared route list keeps the wider drawing\'s place within half its spacing, and falls back where it does not fit (#331)', () => {
  const st = (x0, x1) => ({ routes: '1', cls: 'c15', n: 1, path: [[x0, 0], [x1, 0]] });
  const mid = (run) => Math.round((run.path[0][0] + run.path.at(-1)[0]) / 2);
  // One 300 px run at 200 px spacing: a single copy at its middle, 150.
  assert.equal(mid(labelRuns([st(0, 300)], 200, () => 60)[0]), 150);
  // A wider copy at 220 is within half a spacing (100): the copy snaps to it.
  const prior = new Map([['1', [[220, 0]]]]);
  assert.equal(mid(labelRuns([st(0, 300)], 200, () => 60, () => true, { prior })[0]), 220);
  // One at the far end is 150 away, beyond half a spacing: it is not followed.
  assert.equal(mid(labelRuns([st(0, 300)], 200, () => 60, () => true, { prior: new Map([['1', [[320, 0]]]]) })[0]), 150);
  // Where the wider place no longer clears this drawing, the free choice is the fallback.
  const blocked = (path) => !path.slice(1).some((p, i) => Math.min(path[i][0], p[0]) < 225 && Math.max(path[i][0], p[0]) > 215);
  assert.equal(mid(labelRuns([st(0, 300)], 200, () => 60, blocked, { prior })[0]), 150);
  // A list the wider drawing did not set has no prior and is placed as before.
  assert.equal(mid(labelRuns([st(0, 300)], 200, () => 60, () => true, { prior: new Map([['2', [[220, 0]]]]) })[0]), 150);
});

test('the side chosen across zooms holds while hard-clear, and soft ink alone cannot flip it (#331, lettering audit F1)', () => {
  const marks = [handMark(1, 'Mill Station', [[0, 0]], { end: true })];
  const preferred = (side) => () => side;
  const raw = (n, anchor) => n.options.find((o) => o.anchor === anchor)?.score;
  // One street through the chosen ('left') place: the raw gap is under the side cost
  // (SIDE_COST, 60), so the chosen side stays.
  const [mild] = names(marks, [], [], sheet, [streetAlong(0, 5, 250)], null, undefined, [], preferred('left'));
  assert.ok(raw(mild, 'left') - raw(mild, 'right') < 60, `mild obstruction gap ${raw(mild, 'left') - raw(mild, 'right')} is under the side cost`);
  assert.equal(mild.anchor, 'left', 'a lightly obstructed chosen side is kept');
  assert.equal(mild.sideWhy, undefined);
  // Streets through every place on the chosen side: the raw ink gap now far beats any
  // score cost, but bus-street ink is soft — it does not hard-block the side. Before this
  // rule the gap flipped Union Station's name across its mark at z12-14 (audit F1). The
  // chosen side is kept, however obstructed softly.
  const streets = Array.from({ length: 13 }, (_, i) => streetAlong(-18 + i * 3, 5, 250));
  const [heavy] = names(marks, [], [], sheet, streets, null, undefined, [], preferred('left'));
  assert.ok(raw(heavy, 'left') - raw(heavy, 'right') > 60, `heavy obstruction gap ${raw(heavy, 'left') - raw(heavy, 'right')} beats the side cost`);
  assert.equal(heavy.anchor, 'left', 'soft ink alone no longer flips the chosen side');
  assert.equal(heavy.sideWhy, undefined);
  // Hard-blocked still flips, with its reason: a second station hard against Mill on the
  // chosen side, named first (hub outranks end), so every 'left' place of Mill's collides
  // with its name while the far side stays clear.
  const blocker = handMark(2, 'Blocker', [[55, 0]], { hub: true });
  const pair = names([handMark(1, 'Mill Station', [[0, 0]], { end: true }), blocker], [], [], sheet, [], null, undefined, [], (m) => (m.id === 1 ? 'left' : null));
  const mill = pair.find((n) => n.mark.id === 1);
  assert.ok(mill, 'Mill Station is named beside the blocker');
  assert.notEqual(mill.anchor, 'left', 'a hard collision on the chosen side lets the clear side win');
  assert.match(mill.sideWhy, /the side chosen across zooms \(left\) is not clear here; placed \S+/, 'leaving the chosen side records its reason');
});

test('a picked route\'s second place can leave the chosen side, and records why (#331, #117)', () => {
  const s1 = SHEETS.find((s) => s.opens);
  const o1 = toPx([-105, 39.75], s1.zoom);
  const at1 = (x, y) => toLonLat([o1[0] + x, o1[1] + y], s1.zoom);
  const lines = railLines(all([line({ mode: 'rail', route: 'E', color: '#552683', slot: 0 }, [at1(0, -300), at1(0, 300)])]), s1);
  const marks = stationMarks(all([point({ id: 1, name: 'City', served: true, lines: 'E' }, at1(0, 0))]), lines, s1);
  const streets = [-24, -12, 0, 12, 24].map((y) => ({ cls: 'c30', routes: y ? '1' : '28', n: 1, hw: 30, path: [[o1[0] - 200, o1[1] + y], [o1[0] + 200, o1[1] + y]] }));
  const [plain] = names(marks, lines, [], s1, streets);
  const [n] = names(marks, lines, [], s1, streets, null, undefined, [], () => plain.anchor);
  assert.equal(n.anchor, plain.anchor, 'the ordinary name keeps the chosen side');
  const alt = n.alts.find((a) => a.routes.includes('28'));
  assert.ok(alt, 'it has a second place for the picked 28');
  assert.notEqual(alt.anchor, plain.anchor, 'the second place leaves the chosen side to clear the picked route');
  assert.match(alt.sideWhy, new RegExp(`the side chosen across zooms \\(${plain.anchor}\\)`), 'the second place records why it left the chosen side');
});

test('every bus street is drawn; one with no sheet mark is on every sheet; a blip takes the class of the stretches beside it', () => {
  const street = (cls, zoom, coords) => line({ mode: 'bus', cls, routes: '1', n: 1, hw: 15, zoom }, coords);
  const streets = all([
    street('c15', 'far', [at(0, 0), at(100, 0)]),
    street('c60', 'far', [at(100, 0), at(106, 0)]),
    street('c15', 'far', [at(106, 0), at(200, 0)]),
    street('c30', undefined, [at(0, 50), at(200, 50)]),
    street('c30', 'near', [at(0, 90), at(200, 90)]),
  ]);
  const drawn = busStreets(streets, sheet);
  assert.equal(drawn.length, 4);
  assert.deepEqual(drawn.map((s) => s.cls), ['c15', 'c15', 'c15', 'c30']);
});

test('a sheet is rail, bus, stations and letters, and lettering reads on its colour', () => {
  const routes = all([line({ mode: 'rail', route: 'A', color: '#57C1E9', slot: 0 }, [at(0, 0), at(400, 0)])]);
  const stations = all([point({ id: 1, name: 'Mill', served: true, lines: 'A', end: true }, at(0, 0))]);
  const streets = all([line({ mode: 'bus', cls: 'c15', routes: '1 2', n: 2, hw: 15, zoom: 'far' }, [at(0, 80), at(200, 80)])]);
  const kinds = drawSheet({ routes, stations, streets }, sheet).features.map((f) => f.properties.shape ?? f.properties.kind);
  for (const kind of ['bus', 'rail', 'bar', 'name', 'letter']) assert.ok(kinds.includes(kind), `no ${kind}`);
  assert.equal(inkOn('#C4D600'), '#10151d');
  assert.equal(inkOn('#552683'), '#ffffff');
});

test('a second track beside a line is not drawn, and a line that never runs alone still gets its letter', () => {
  const rail = (route, slot, coords) => line({ mode: 'rail', route, color: '#57C1E9', slot }, coords);
  const routes = all([
    rail('A', 0.5, [at(0, 0), at(400, 0)]),
    // A second track of A, a few pixels to one side and ending short: no part of the drawing.
    rail('A', 0.5, [at(360, 3), at(385, 3)]),
    rail('B', -0.5, [at(0, 0), at(400, 0)]),
  ]);
  const lines = railLines(routes, sheet);
  assert.equal(lines[0].paths.length, 1);
  assert.ok(Math.abs(length(lines[0].paths[0]) - 400) < 2, 'the line does not fold back along its second track');
  const set = letters(lines, [], sheet);
  assert.deepEqual([...new Set(set.map((l) => l.route))].sort(), ['A', 'B']);
});

test('a short line wholly sharing a pack still carries its own letter', () => {
  const lines = [
    { route: 'A', color: '#ff0000', paths: [[[0, 0], [500, 0]]] },
    { route: 'B', color: '#0000ff', paths: [[[80, 6], [200, 6]]] },
  ];
  const set = letters(lines, [], sheet);
  assert.ok(set.some((p) => p.route === 'B'));
  assert.ok(set.filter((p) => p.route === 'B').every((p) => p.at[0] >= 80 && p.at[0] <= 200 && p.at[1] === 6));
});

test('a shared line stays lettered between dense station bars without touching them', () => {
  const lines = [
    { route: 'A', color: '#ff0000', paths: [[[0, 0], [500, 0]]] },
    { route: 'B', color: '#0000ff', paths: [[[80, 6], [400, 6]]] },
  ];
  const marks = Array.from({ length: 14 }, (_, i) => ({ ends: [[i * 38, -4], [i * 38, 10]], more: [] }));
  const set = letters(lines, marks, sheet);
  assert.deepEqual([...new Set(set.map((p) => p.route))].sort(), ['A', 'B']);
  for (const p of set) for (const m of marks) assert.ok(nearest(m.ends, p.at).d >= SIZES.letterDisc[sheet.id] + 1, 'the disc edge clears the entire station bar');
});

test('a stretch of line between dense station bars still carries its letter (#445)', () => {
  const lines = [{ route: 'W', color: '#009daa', paths: [[[0, 0], [900, 0]]] }];
  // Bars along the track, as light-rail stations are drawn: each 28px long, centres 54px
  // apart, so the gap between bars is 26px — nowhere even the minimum preferred clearance.
  const marks = Array.from({ length: 17 }, (_, i) => ({ ends: [[i * 54 - 14, 0], [i * 54 + 14, 0]], more: [] }));
  const set = letters(lines, marks, sheet).filter((p) => p.route === 'W');
  assert.ok(set.length >= 2, 'letters along the dense stretch, not only one at its clearest point');
  assert.ok(set.some((p) => p.at[0] < 200), 'and one near its start (#445)');
  const discClear = SIZES.letterDisc[sheet.id] + 1;
  for (const p of set) for (const m of marks) assert.ok(nearest(m.ends, p.at).d >= discClear, 'the disc edge still clears every bar end');
});

test('one line never shows its letter three times in a phone view, and still names itself (#951)', () => {
  const { w, h } = SIZES.letterView;
  const inBox = (xs, ys) => Math.max(...xs) - Math.min(...xs) <= w && Math.max(...ys) - Math.min(...ys) <= h;
  // Three paths meet at one place: each path was lettered on its own, so three copies
  // could sit in one view at the knot. Two are the calm cost the design accepts; three
  // are refused.
  const knot = [{ route: 'E', color: '#552683', paths: [[[0, 0], [1000, 0]], [[1000, 0], [2000, 100]], [[1000, 0], [2000, -100]]] }];
  const set = letters(knot, [], sheet).filter((p) => p.route === 'E').map((p) => p.at);
  assert.ok(set.length >= 3, 'the line is lettered');
  for (let i = 0; i < set.length; i++) for (let j = i + 1; j < set.length; j++) for (let k = j + 1; k < set.length; k++) {
    assert.ok(!inBox([set[i][0], set[j][0], set[k][0]], [set[i][1], set[j][1], set[k][1]]), 'three copies fit one phone view');
  }
  // A long straight line keeps a letter within a view of every point of it.
  const long = [{ route: 'W', color: '#009daa', paths: [[[0, 0], [4000, 0]]] }];
  const wl = letters(long, [], sheet).filter((p) => p.route === 'W').map((p) => p.at);
  for (let x = 0; x <= 4000; x += 25) assert.ok(wl.some((q) => Math.abs(q[0] - x) <= w), `x=${x} is within a view of a letter`);
});

test('a line letter keeps the wider drawing place across the fractional gap (#331)', () => {
  const lines = [{ route: 'W', color: '#009daa', paths: [[[0, 0], [2400, 0]]] }];
  // Prior places from the wider drawing: one near the start, one near the first middle
  // place, one near the end, and one off the line (which is ignored).
  const prior = new Map([['W', [[32, 0], [420, 0], [2368, 0], [900, 40]]]]);
  const kept = letters(lines, [], sheet, prior).filter((p) => p.route === 'W').sort((a, b) => a.at[0] - b.at[0]);
  const { w } = SIZES.letterView;
  assert.ok(kept[0].at[0] <= 100 && kept.at(-1).at[0] >= 2300, 'coverage still reaches both ends of the line');
  for (let x = 0; x <= 2400; x += 10) assert.ok(kept.some((p) => Math.abs(p.at[0] - x) <= w), `x=${x} is within a view of a letter`);
  assert.ok(kept.some((p) => Math.abs(p.at[0] - 420) <= w / 2), 'the disc near the prior place keeps it');
  assert.ok(!kept.some((p) => Math.abs(p.at[1] - 40) <= 2 && Math.abs(p.at[0] - 900) <= 2), 'a prior off the line is never used');
});

test('a station bar is square across its line, and a line that ends at a station ends on its bar', () => {
  const rail = line({ mode: 'rail', route: 'A', color: '#57C1E9', slot: 0 }, [at(0, 0), at(300, 120)]);
  const lines = railLines(all([rail]), sheet);
  const marks = stationMarks(all([
    point({ id: 1, name: 'Mill', served: true, lines: 'A' }, at(150, 60)),
    point({ id: 2, name: 'Orchard', served: true, lines: 'A', end: true }, at(300, 120)),
  ]), lines, sheet);
  const along = [300, 120].map((v) => v / Math.hypot(300, 120));
  for (const mark of marks) {
    const [a, b] = mark.ends;
    const across = [(b[0] - a[0]) / (mark.span || 1), (b[1] - a[1]) / (mark.span || 1)];
    assert.ok(Math.abs(across[0] * along[0] + across[1] * along[1]) < 0.1, `${mark.name} bar is square to the line`);
  }
  const last = marks.find((mark) => mark.name === 'Orchard');
  const mid = [(last.ends[0][0] + last.ends[1][0]) / 2, (last.ends[0][1] + last.ends[1][1]) / 2];
  const tip = lines[0].paths[0].at(-1);
  const head = lines[0].paths[0][0];
  const off = Math.min(Math.hypot(tip[0] - mid[0], tip[1] - mid[1]), Math.hypot(head[0] - mid[0], head[1] - mid[1]));
  assert.ok(off < 1.5, `the line ends ${off.toFixed(1)} px from its bar`);
});

test('the two halves of a divided road are one line down the middle with the routes of both', () => {
  const street = (routes, y) => line({ mode: 'bus', cls: 'c15', routes, n: 1, hw: 15, zoom: 'far' }, [at(0, y), at(300, y)]);
  const drawn = busStreets(all([street('1', 0), street('2', 4)]), sheet);
  assert.equal(drawn.length, 1);
  assert.deepEqual(drawn[0].routes.split(' ').sort(), ['1', '2']);
  const ys = drawn[0].path.map((p) => p[1] - origin[1]);
  assert.ok(Math.min(...ys) > 0.5 && Math.max(...ys) < 3.5, `drawn between the two, at ${ys[0].toFixed(1)}`);
});

test('a street folded into one beside it adds its routes only along the stretch they share, not along all of the other', () => {
  // A long street (route 1) and a second street (route 2) beside it for its first 100 px that then turns away.
  const street = (routes, coords) => line({ mode: 'bus', cls: 'c15', routes, n: 1, hw: 15, zoom: 'far' }, coords);
  const drawn = busStreets(all([street('1', [at(0, 0), at(600, 0)]), street('2', [at(0, 3), at(100, 3), at(100, 200)])]), sheet);
  const carry2 = drawn.filter((s) => s.routes.split(' ').includes('2'));
  const xs = carry2.flatMap((s) => s.path.filter((p) => Math.abs(p[1] - origin[1]) < 6).map((p) => p[0] - origin[0]));
  assert.ok(xs.length && Math.max(...xs) < 140, `route 2 stops where the streets part, not at ${Math.max(...xs).toFixed(0)} px along route 1's street`);
  const far = drawn.filter((s) => s.path.some((p) => p[0] - origin[0] > 300));
  assert.ok(far.length && far.every((s) => s.routes === '1'), 'route 1 runs on alone past the turn');
});

test('a short break between two ends that share a route is bridged, and a short stretch takes the weight of the street it runs into', () => {
  const street = (cls, routes, coords) => line({ mode: 'bus', cls, routes, n: 1, hw: 15, zoom: 'far' }, coords);
  const drawn = busStreets(all([
    street('c15', '1', [at(0, 0), at(200, 0)]),
    street('c15', '1', [at(208, 0), at(400, 0)]),
    street('c60', '1 2', [at(400, 0), at(430, 0)]),
  ]), sheet);
  const xs = drawn.flatMap((s) => [s.path[0][0], s.path.at(-1)[0]]).map((x) => Math.round(x - origin[0])).sort((a, b) => a - b);
  assert.ok(xs.includes(208) && !xs.includes(200), 'the first street reaches the second');
  assert.deepEqual([...new Set(drawn.map((s) => s.cls))], ['c15']);
});

test('a loose end is bridged only where its route guide runs between: a loop is not cut across (#955)', () => {
  const street = (coords) => line({ mode: 'bus', cls: 'c15', routes: '1', n: 1, hw: 15, zoom: 'near' }, coords);
  const streets = all([street([at3(0, 0), at3(0, 30)]), street([at3(15, 0), at3(15, 30)])]);
  const guide = (coords) => all([line({ mode: 'bus', route: '1' }, coords)]);
  const reaches = (drawn) => drawn.some((s) => s.path.some(([x, y]) => x - origin3[0] > 2 && x - origin3[0] < 13 && y - origin3[1] > 2 && y - origin3[1] < 28));
  assert.ok(reaches(busStreets(streets, near)), 'without a guide the two ends are bridged');
  // The route really goes round the top: the guide never runs across the gap.
  assert.ok(!reaches(busStreets(streets, near, [], [], [], guide([at3(0, 0), at3(0, 50), at3(15, 50), at3(15, 0)]))), 'the guide goes round, so the ends are not bridged across');
});

test('a name is shortened only where the full name sits badly, and the short form stays plain', () => {
  assert.equal(shortened('Mill Station'), 'Mill Stn');
  assert.equal(shortened('Orchard'), 'Orchard');
  const rail = line({ mode: 'rail', route: 'A', color: '#57C1E9', slot: 0 }, [at(0, 0), at(300, 0)]);
  const lines = railLines(all([rail]), sheet);
  const marks = stationMarks(all([point({ id: 1, name: 'Mill Station', served: true, lines: 'A', end: true }, at(150, 0))]), lines, sheet);
  assert.equal(names(marks, lines, [], sheet)[0].text, 'Mill Station', 'open ground: written out');
});

test('a turnaround too small to read as a ring is drawn as the point its streets meet at', () => {
  const street = (coords) => line({ mode: 'bus', cls: 'c15', routes: '1', n: 1, hw: 15, zoom: 'far' }, coords);
  const drawn = busStreets(all([
    street([at(0, 0), at(200, 0)]),
    street([at(200, 0), at(208, -5)]),
    street([at(208, -5), at(208, 5)]),
    street([at(208, 5), at(200, 0)]),
  ]), sheet);
  assert.equal(drawn.length, 1, 'only the street that led to the ring is left');
  assert.ok(length(drawn[0].path) > 195, 'and it is still whole');
});

// The same, on the third sheet, where a short walk is many pixels.
// The near (two-carriageway) street drawing path, used from zoom 16 (#81); the tests keep the
// kind zoom-14 pixel scale for their distances. Sheet 3 itself now draws the joined graph (#240).
const near = { ...SHEETS.find((s) => s.id === 3), streets: 'near' };
const origin3 = toPx([-105, 39.75], near.zoom);
const at3 = (x, y) => toLonLat([origin3[0] + x, origin3[1] + y], near.zoom);
const hall = (id, corners) => ({ type: 'Feature', properties: { id, name: `Hall ${id}` }, geometry: { type: 'Polygon', coordinates: [[...corners, corners[0]]] } });

test('nearby street ends stay connected when welding pulls them to distant corners', () => {
  const whole = SHEETS.find((s) => s.whole);
  const origin = toPx([-100, 40], whole.zoom);
  const at = ([x, y]) => toLonLat([origin[0] + x, origin[1] + y], whole.zoom);
  // One continuous street, with a few short surveyed links and some reversed pieces.
  // Tidying its two subpixel links leaves nearby ends to weld to different corners,
  // opening a gap much larger than either short link on the widest drawing.
  const paths = [
    [[0, -8], [0, -20]], [[0.2, -6.2], [0, -8]],
    [[-0.1, -2.9], [0.2, -6.2]], [[-0.2, -1.3], [-0.1, -2.9]],
    [[-0.2, -1.3], [-0.3, 1.4]], [[-0.3, 1.4], [0, 2]],
    [[0, 2], [0.1, 4.3]], [[0.3, 4.8], [0.1, 4.3]],
    [[0.3, 4.8], [-0.3, 7.5]], [[0.4, 9.8], [-0.3, 7.5]],
    [[0.4, 9.8], [-0.3, 11.8]], [[-0.3, 11.8], [-0.2, 13.9]],
    [[-0.2, 13.9], [-0.2, 15.9]], [[-0.2, 15.9], [0, 27.9]],
  ];
  const streets = all(paths.map((path) => line({ cls: 'c15', routes: '1', n: 1, hw: 15, zoom: 'far' }, path.map(at))));
  const guides = all(streets.features.map((f) => ({ ...f, properties: { mode: 'bus', route: '1' } })));
  for (const sheet of SHEETS.filter((s) => s.whole || s.opens)) {
    const drawn = busStreets(streets, sheet, [], [], [], guides);
    const key = (p) => p.map((v) => v.toFixed(5)).join();
    const seen = new Set([key(drawn[0].path[0])]);
    for (let grown = true; grown;) {
      grown = false;
      for (const s of drawn) {
        const [a, b] = [key(s.path[0]), key(s.path.at(-1))];
        if (seen.has(a) !== seen.has(b)) { seen.add(a).add(b); grown = true; }
      }
    }
    assert.ok(drawn.every((s) => seen.has(key(s.path[0]))), `the street stays connected at zoom ${sheet.zoom}`);
    const middle = toPx(at([-0.3, 1.4]), sheet.zoom);
    assert.ok(drawn.some((s) => nearest(s.path, middle).d < 2), `the street still passes its middle at zoom ${sheet.zoom}`);
  }
});

test("a bus station's hall is drawn where it is wide enough to see, and a street that stops at its wall ends on it", () => {
  const terminals = all([
    hall(1, [at3(100, -10), at3(160, -10), at3(160, 10), at3(100, 10)]),
    hall(2, [at3(300, -1), at3(360, -1), at3(360, 1), at3(300, 1)]),
  ]);
  const walls = halls(terminals, near);
  assert.deepEqual(walls.map((w) => w.id), [1], 'the sliver of a hall is left for a closer sheet');
  // The street's data stops four pixels short of the wall and hooks aside in its last yards.
  const street = line({ mode: 'bus', cls: 'c15', routes: '1', n: 1, hw: 15, zoom: 'near' }, [at3(0, 0), at3(90, 0), at3(96, 4)]);
  const [drawn] = busStreets(all([street]), near, walls);
  const tip = drawn.path.at(-1);
  assert.ok(nearest(walls[0].ring, tip).d < 0.5, 'the street ends on the wall');
  assert.ok(Math.abs(tip[1] - drawn.path.at(-2)[1]) < 0.5 && Math.abs(tip[1] - origin3[1]) < 3, 'and arrives square to it, without its hook');
  const sheet3 = drawSheet({ routes: all([]), stations: all([]), streets: all([street]), terminals }, near);
  assert.equal(sheet3.features.filter((f) => f.properties.kind === 'hall').length, 1);
});

test('a hall that is a real room on the ground is marked from the zoom-12 drawing, though it is under hallWide px wide there (#568)', () => {
  // On the zoom-12 sheet (`sheet`): one room 8x2 px (under 2 px by area over its reach,
  // about 28 m across on the ground) and one lane 30x0.5 px (about 7 m across).
  const room = hall(1, [at(0, -1), at(8, -1), at(8, 1), at(0, 1)]);
  const lane = hall(2, [at(100, -0.25), at(130, -0.25), at(130, 0.25), at(100, 0.25)]);
  const terminals = all([room, lane]);
  // Transit centers from 12.5 (DESIGN.md, "By zoom level"): the zoom-12 drawing serves
  // 12.5, so the room is in it and in a drawing at 12.5 itself, lane or no lane.
  assert.deepEqual(halls(terminals, sheet).map((w) => w.id), [1], 'the room is drawn at zoom 12, the lane is not');
  assert.deepEqual(halls(terminals, sheetAt(12.5)).map((w) => w.id), [1]);
  assert.deepEqual(halls(terminals, sheetAt(13.5)).map((w) => w.id), [1]);
  const drawn = drawSheet({ routes: all([]), stations: all([]), streets: all([]), terminals }, sheet);
  assert.deepEqual(drawn.features.filter((f) => f.properties.kind === 'hall').map((f) => f.properties.id), [1], 'and drawn on the sheet');
  // Before the zoom-12 drawing the room stays unmarked, however wide it is in metres.
  assert.deepEqual(halls(terminals, sheetAt(11)).map((w) => w.id), [], 'nothing at zoom 11');
  // The lane is still only drawn where it is hallWide px wide, on the closest sheet.
  assert.deepEqual(halls(terminals, SHEETS.find((s) => s.id === 4)).map((w) => w.id), [1, 2]);
});

test('a bus-only hall is named beside it from the zoom-13 drawing on, and never below 13 (#578)', async () => {
  // A room 200x40 px on sheet 3, so 50x10 px on the zoom-12 drawing: a real hall there.
  const terminals = all([hall(1, [at3(100, -20), at3(300, -20), at3(300, 20), at3(100, 20)])]);
  const data = { routes: all([]), stations: all([]), streets: all([]), terminals };
  const names = (z) => drawSheet(data, sheetAt(z)).features.filter((f) => f.properties.kind === 'hall-label').map((f) => f.properties.text);
  // The zoom-13 drawing is the earliest that can carry the name: the map redraws at whole
  // zooms, so 12.5 (the zoom-12 drawing) still has none.
  assert.deepEqual(names(12), [], 'the zoom-12 drawing carries no hall name');
  assert.deepEqual(names(12.5), []);
  assert.deepEqual(names(13), ['Hall 1']);
  assert.deepEqual(names(13.5), ['Hall 1']);
  assert.deepEqual(names(14), ['Hall 1']);
  assert.deepEqual(names(11), []);
  assert.deepEqual(names(10), []);
  // A hall that is a rail station's is not named again: that station's name is its name (Union Station).
  const station = point({ id: 1, name: 'Union Station', served: true, lines: 'A' }, at3(200, 0));
  assert.deepEqual(drawSheet({ ...data, stations: all([station]) }, sheetAt(13)).features.filter((f) => f.properties.kind === 'hall-label'), []);
  // The page keeps the name off below 13, though the hall itself is drawn from 12.
  const { sheetStyle, HALL_NAME_FROM } = await import('../public/js/sheets/style.js');
  assert.equal(HALL_NAME_FROM, 13);
  const style = sheetStyle('light', [], [], { continuous: true });
  const layer = (id) => style.layers.find((l) => l.id === id);
  assert.equal(layer('hall-label-2').minzoom, 13, 'nothing on the zoom-12 drawing');
  assert.equal(layer('hall-label-2').metadata['rtd:from'], 13, 'the handoff holds the edge crossfade too');
  assert.equal(layer('hall-label-1.5'), undefined, 'no hall name at zoom 11');
});

test('a turnaround whose data stops short of the street it leaves from is drawn closed', () => {
  const street = (routes, coords) => line({ mode: 'bus', cls: 'c15', routes, n: 1, hw: 15, zoom: 'near' }, coords);
  const drawn = busStreets(all([
    street('1', [at3(0, 0), at3(300, 0)]),
    // A loop of the same route off to one side, each end a short walk from the street.
    street('1', [at3(100, -15), at3(100, -60), at3(160, -60), at3(160, -15)]),
    // Another route's stub as near to the street is left alone.
    street('2', [at3(240, -15), at3(240, -80)]),
  ]), near);
  // The street is cut at each corner the loop makes with it: its pieces lie along y = 0.
  const main = drawn.filter((s) => s.path.every((p) => Math.abs(p[1] - origin3[1]) < 1));
  const reach = (p) => Math.min(...main.map((s) => nearest(s.path, p).d));
  const loop = drawn.find((s) => s.routes === '1' && s.path.some((p) => p[1] - origin3[1] < -50));
  for (const end of [loop.path[0], loop.path.at(-1)]) assert.ok(reach(end) < 1, 'the loop reaches the street');
  assert.ok(main.some((s) => Math.abs(s.path[0][0] - origin3[0] - 100) < 1 || Math.abs(s.path.at(-1)[0] - origin3[0] - 100) < 1), 'and the street has a corner where it does');
  const stub = drawn.find((s) => s.routes === '2');
  assert.ok(Math.min(...[stub.path[0], stub.path.at(-1)].map(reach)) > 10, 'the other route is not joined on');
});

test('two ways round a strip too thin to see into are drawn as one street with the routes of both', () => {
  const street = (cls, routes, coords) => line({ mode: 'bus', cls, routes, n: 1, hw: 15, zoom: 'far' }, coords);
  const streets = all([
    street('c15', '1', [at(0, 0), at(100, 0)]),
    street('c15', '1', [at(100, 0), at(130, 0)]),
    street('c15', '1', [at(130, 0), at(230, 0)]),
    // Route 2 leaves the street and comes back to it a block later, nine pixels to one side at most.
    street('c60', '2', [at(100, 0), at(115, -9)]),
    street('c60', '2', [at(115, -9), at(130, 0)]),
  ]);
  const drawn = busStreets(streets, sheet);
  const guides = all(streets.features.map((f) => ({ ...f, properties: { mode: 'bus', route: f.properties.routes } })));
  assert.deepEqual(busStreets(streets, sheet, [], [], [], guides), drawn, 'source guides keep the thin strip behavior');
  assert.ok(drawn.every((s) => s.path.every((p) => Math.abs(p[1] - origin[1]) < 1)), 'no notch is left beside the street');
  const middle = drawn.find((s) => length(s.path) < 40);
  assert.deepEqual(middle.routes.split(' ').sort(), ['1', '2']);
});

test('a route that only crosses a thin strip is not drawn round it', () => {
  const s1 = SHEETS.find((s) => s.opens);
  const o = toPx([-105, 39.75], s1.zoom);
  const ll = (x, y) => toLonLat([o[0] + x, o[1] + y], s1.zoom);
  const street = (cls, routes, coords) => line({ mode: 'bus', cls, routes, n: 1, hw: 15, zoom: 'far' }, coords);
  // Two streets five pixels apart, tied at both ends; route 3 crosses them at x = 60.
  const drawn = busStreets(all([
    street('c15', '1', [ll(-100, 0), ll(0, 0)]), street('c15', '1', [ll(0, 0), ll(60, 0)]), street('c15', '1', [ll(60, 0), ll(120, 0)]), street('c15', '1', [ll(120, 0), ll(220, 0)]),
    street('c15', '2', [ll(0, 0), ll(0, 5)]), street('c15', '2', [ll(0, 5), ll(60, 5)]), street('c15', '2', [ll(60, 5), ll(120, 5)]), street('c15', '2', [ll(120, 5), ll(120, 0)]),
    street('c60', '3', [ll(60, -100), ll(60, 0)]), street('c60', '3', [ll(60, 0), ll(60, 5)]), street('c60', '3', [ll(60, 5), ll(60, 100)]),
  ]), s1);
  const off = drawn.filter((s) => s.routes.split(' ').includes('3') && s.path.some((p) => Math.abs(p[0] - o[0] - 60) > 3));
  assert.deepEqual(off.map((s) => s.routes), [], 'route 3 stays on its own street');
});

test('a street is labelled with its whole list, only where the list fits, and labels of one street stand well apart', () => {
  const st = (x0, x1, routes = '1', y = 0) => ({ routes, cls: 'c15', n: 1, path: [[x0, y], [x1, y]] });
  const ends = (runs) => runs.map((r) => [Math.round(Math.min(r.path[0][0], r.path.at(-1)[0])), Math.round(Math.max(r.path[0][0], r.path.at(-1)[0]))]);
  // Four blocks with one list are one run 420 long: two labels 200 apart, each inside one block. Another street has its own.
  const streets = [st(0, 100), st(100, 220), st(220, 300), st(300, 420), st(0, 90, '1', 50)];
  const runs = labelRuns(streets, 200, () => 60);
  assert.equal(runs.length, 3);
  const [a, b] = ends(runs.filter((r) => r.path[0][1] === 0)).sort((x, y) => x[0] - y[0]);
  const blocks = [[0, 100], [100, 220], [220, 300], [300, 420]];
  for (const w of [a, b]) assert.ok(blocks.some(([lo, hi]) => w[0] >= lo && w[1] <= hi), 'each within a block, clear of the cross streets');
  assert.ok(b[0] - a[0] >= 200, 'and well apart');
  // A list no block can hold runs on across the corners of its run; it is never cut short.
  const long = labelRuns(streets.slice(0, 4), 500, () => 300);
  assert.equal(long.length, 1);
  assert.ok(ends(long)[0][1] - ends(long)[0][0] >= 300);
  assert.equal(long[0].routes, '1');
  // Where the list changes the run ends. A list longer than its run runs on into the next run,
  // and the label then lists every route on the stretch it is lettered along.
  const mixed = [st(0, 100, '1 2'), st(100, 220, '2 1'), st(220, 300, '1 2 3'), st(300, 420, '1')];
  const set = labelRuns(mixed, 100, () => 150);
  assert.deepEqual(set.map((r) => r.routes), ['1 2', '1 2 3']);
  assert.ok(Math.min(set[1].path[0][0], set[1].path.at(-1)[0]) >= 220, 'the joined label lies on the runs whose routes it lists');
  // Downtown: routes join and leave block by block, so no block's list fits it. One label spans
  // the fewest blocks that hold their routes together, and names them all.
  const shifting = [st(0, 100, '1 2 3'), st(100, 200, '1 2 3 4'), st(200, 300, '2 3 4'), st(300, 400, '1 2 3 4 5')];
  const [joined, ...rest] = labelRuns(shifting, 1000, (s) => String(s.routes).split(' ').length * 60);
  assert.equal(rest.length, 0);
  assert.equal(joined.routes, '1 2 3 4');
  assert.ok(Math.max(joined.path[0][0], joined.path.at(-1)[0]) <= 300, 'and stays off the block with a route it does not name');
  // A stretch with no room beside it gives its turn to another.
  assert.equal(labelRuns(streets.slice(0, 4), 200, () => 60, (path) => path[0][0] > 250).length, 1);
  // Sliding (a street's name): one turned down where it would sit moves along its run, within a block
  // first, to the nearest place it is taken; without sliding it is simply left off.
  const stopAt = 50;
  const offStop = (path) => !path.some((p, k) => k && Math.min(path[k - 1][0], p[0]) - 8 < stopAt && Math.max(path[k - 1][0], p[0]) + 8 > stopAt);
  assert.equal(labelRuns([st(0, 100)], 1000, () => 30, offStop).length, 0);
  const [slid] = labelRuns([st(0, 100)], 1000, () => 30, offStop, { slide: true });
  const [lo, hi] = ends([slid])[0];
  assert.ok(lo >= stopAt + 8 || hi <= stopAt - 8, `slid off the stop (${lo}-${hi})`);
  assert.deepEqual(inOrder(['FreeRide', '15L', '120X', '9', '15', 'FF']), ['9', '15', '15L', '120X', 'FF', 'FreeRide']);
});

test('a route list does not repeat its numbers within a screen (lettering audit F6)', () => {
  const st = (x0, x1, routes = '1', y = 0) => ({ routes, cls: 'c15', n: 1, path: [[x0, y], [x1, y]] });
  // Two long blocks side by side: two labels each, 200 apart.
  assert.equal(labelRuns([st(0, 420), st(0, 420, '2', 50)], 200, () => 60).length, 4);
  // Within a screen the next label repeats the numbers already set: one is left off each block.
  const apart = labelRuns([st(0, 420), st(0, 420, '2', 50)], 200, () => 60, () => true, { repeats: { apart: 390, share: 1 } });
  assert.equal(apart.length, 2);
  // A list that adds a route not named nearby still sets; its repeat, with nothing new, does not.
  const mixed = labelRuns([st(0, 420), st(0, 420, '1 2', 50)], 200, () => 60, () => true, { repeats: { apart: 390, share: 1 } });
  assert.deepEqual(mixed.map((r) => r.routes).sort(), ['1', '1 2']);
  // With half its routes already named, a list is kept when share is one and left off at a half.
  const half = labelRuns([st(0, 420), st(0, 420, '1 2', 50)], 200, () => 60, () => true, { repeats: { apart: 390, share: 0.5 } });
  assert.deepEqual(half.map((r) => r.routes), ['1']);
});

test('route lists keep their measured boxes 17 px apart and off station names (#1100)', () => {
  const st = (x0, x1, routes = '1', y = 0) => ({ routes, cls: 'c15', n: 1, path: [[x0, y], [x1, y]] });
  const size = 10;
  const need = (s, rows = 1) => inOrder(String(s.routes).split(' ')).join(', ').length * size * 0.5 + 8;
  const measure = (path, rows, text, w) => {
    const [a, b] = [path[0], path.at(-1)];
    return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, w, h: rows * size * 1.15, angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
  };
  const centre = (r) => [(r.path[0][0] + r.path.at(-1)[0]) / 2, (r.path[0][1] + r.path.at(-1)[1]) / 2];
  // Two crossing streets whose labels would sit on each other: the second slides along its
  // own street so their boxes stand at least 17 px apart (horizontal box 33x11.5, turned one 11.5x33).
  const crossing = labelRuns([st(0, 300, '1 2 3'), { routes: '4 5 6', cls: 'c15', n: 3, path: [[150, -150], [150, 150]] }], 1000, need, () => true,
    { slide: true, gap: SIZES.busLabelGap, measure });
  assert.equal(crossing.length, 2);
  const up = crossing.find((r) => r.path[0][0] === 150);
  assert.ok(Math.abs(centre(up)[1]) >= (need({ routes: '1 2 3' }) + size * 1.15) / 2 + SIZES.busLabelGap - 1e-6, `vertical list cleared the horizontal one (y ${centre(up)[1]})`);
  // A station name's box: a list is moved off it, or left off where it cannot move.
  const name = { x: 150, y: 0, w: 30, h: 12, angle: 0 };
  const moved = labelRuns([st(0, 300, '1 2 3')], 1000, need, () => true, { slide: true, gap: SIZES.busLabelGap, measure, avoid: [name] });
  assert.equal(moved.length, 1);
  assert.ok(Math.abs(centre(moved[0])[0] - 150) >= need({ routes: '1 2 3' }) / 2 + 15 - 1e-6, 'the list clears the name box');
  assert.equal(labelRuns([st(0, 300, '1 2 3')], 1000, need, () => true, { gap: SIZES.busLabelGap, measure, avoid: [name] }).length, 0, 'without sliding it is left off');
  // Pieces of one split list keep the same 17 px gap as different lists (six numbers each).
  const many = '1 2 3 4 5 6 7 8 9 A B C';
  const pieces = labelRuns([st(0, 210, many)], 1000, need, () => true, { gap: SIZES.busLabelGap, measure });
  assert.equal(pieces.length, 2, 'both pieces set');
  const [p, q] = pieces.sort((a, b) => centre(a)[0] - centre(b)[0]);
  assert.ok(centre(q)[0] - centre(p)[0] - (need({ routes: p.routes }) + need({ routes: q.routes })) / 2 >= SIZES.busLabelGap - 1e-6, 'pieces stand 17 px apart');
});

test('a route list that leaves out routes a fuller list beside it names says so, so it never reads complete', () => {
  const st = (x0, x1, routes = '1', y = 0) => ({ routes, cls: 'c15', n: 1, path: [[x0, y], [x1, y]] });
  // Two lists set close together, as on neighbouring lines of one street: the shorter is
  // marked with how many routes it leaves out.
  const runs = labelRuns([st(0, 200, '1 2'), st(0, 200, '1 2 3', 20)], 200, () => 50);
  assert.equal(runs.find((r) => r.routes === '1 2')?.omitted, 1, 'the shorter list says one route more is here');
  assert.equal(runs.find((r) => r.routes === '1 2 3')?.omitted, undefined, 'the fuller list reads complete');
  // A street away, it stands on its own: only lists read together are marked.
  const apart = labelRuns([st(0, 200, '1 2'), st(0, 200, '1 2 3', 200)], 200, () => 50);
  assert.equal(apart.find((r) => r.routes === '1 2')?.omitted, undefined);
  // A common name stands for its whole family: expanded, it leaves nothing out.
  const family = labelRuns([st(0, 200, '83'), st(0, 200, '83D 83L', 20)], 200, () => 50, () => true, { expand: (t) => String(t).split(' ').flatMap((r) => (r === '83' ? ['83D', '83L'] : [r])).join(' ') });
  assert.equal(family.find((r) => r.routes === '83')?.omitted, undefined);
});

test('a homeless list is set grown only where its glyph carries every route it names (#321)', () => {
  const st = (x0, x1, routes = '1', y = 0) => ({ routes, cls: 'c15', n: 1, path: [[x0, y], [x1, y]] });
  const wide = (s, rows = 1) => (rows > 1 ? 46 : String(s.routes).split(' ').join(', ').length * 4.25 + 8);
  // One street: a placed label at 32, then runs whose places fall within 170 of it
  // or of the label at 275. The 133 list's own run (112-143) is too short, and the
  // subset run after it bends, so neither is set spaced; grown from the 133 run its
  // glyph (112-218) carries AT, clear of the 35 label's glyph (10-54).
  const chain = [
    st(0, 64, '35 83D'), st(64, 112, '35 83D 83L'), st(112, 143, '133 135 139 483 AT'),
    st(143, 180, '133 135 139 483'), { routes: '133 135 139 483', cls: 'c15', n: 1, path: [[180, 0], [218, 12]] },
    { routes: '135 139 483', cls: 'c15', n: 1, path: [[218, 12], [332, 12]] },
  ];
  const runs = labelRuns(chain, 170, wide);
  const homeless = runs.filter((r) => r.routes === '133 135 139 483 AT');
  assert.equal(homeless.length, 1, 'the homeless list is set once, grown along its stretch');
  assert.equal(homeless[0].homeless, true, 'and tagged for the page (#321)');
  assert.ok(runs.some((r) => r.routes === '35 83D'), 'the spaced neighbour keeps its label');
  // Grown the other way its glyph would carry no AT: no label may name AT there.
  const east = labelRuns([...chain.slice(0, 3), st(143, 343, '133 135 139 483')], 170, wide);
  assert.equal(east.filter((r) => r.routes === '133 135 139 483 AT').length, 0, 'a glyph missing a named route sets nothing');
});

const st = (path, more = {}) => ({ cls: 'c15', routes: '1', n: 1, hw: 15, path, ...more });
const tips = (list) => list.flatMap((s) => [s.path[0], s.path.at(-1)]);
const meets = (list, p) => tips(list).filter((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.1).length;

test('streets have a corner wherever they meet: at a side street, at a crossing, and where an end stops a hair short', () => {
  const drawn = noded([
    st([[0, 0], [300, 0]]),
    // A side street that ends on the middle of the first.
    st([[100, 0], [100, -80]]),
    // One that crosses it.
    st([[200, -60], [200, 60]]),
    // One whose end stops two pixels short of it, and one too far off to be meant for it.
    st([[260, 2], [260, 70]]),
    st([[40, 20], [40, 90]]),
  ], 3, 7);
  assert.equal(meets(drawn, [100, 0]), 3, 'the street is cut where the side street ends on it');
  assert.equal(meets(drawn, [200, 0]), 4, 'both streets are cut where they cross');
  assert.equal(meets(drawn, [260, 0]), 3, 'the near end is led onto the street');
  assert.equal(meets(drawn, [40, 20]), 1, 'the far end is left where it is');
  assert.ok(Math.abs(drawn.reduce((n, s) => n + length(s.path), 0) - (300 + 80 + 120 + 70 + 70)) < 3, 'nothing is added or lost');
});

test('an end a hair off a street just short of its corner is led on to that corner', () => {
  // Too near the corner for the street to be cut there, and too far from the corner to be one with it.
  const drawn = noded([st([[0, 0], [70, 0]]), st([[70, 0], [140, 0]]), st([[68, 2.8], [68, 80]])], 3, 7);
  assert.equal(meets(drawn, [70, 0]), 3, 'the side street meets the corner');
});

test('a short zigzag of one street between two corners keeps the street whole', () => {
  // The Flatiron Flyer's street just north of Union Station, on the zoom-10 sheet: links a pixel
  // or two long, the same point an end of two of them. Welded one street at a time, that point went to
  // a corner for one link and to another, six pixels away, for the next: every link then began and ended
  // at one corner and was dropped, and the street broke in two with a hole between.
  const drawn = noded([
    st([[109244.6, 198873.8], [109243.2, 198882.4]]),
    st([[109243.2, 198882.4], [109243.9, 198884.7]]),
    st([[109243.9, 198884.7], [109242.3, 198886.3]]),
    st([[109242.3, 198886.3], [109242.2, 198887.3]]),
    st([[109242.2, 198888.4], [109242.3, 198890.8]]),
    st([[109242.2, 198888.4], [109242.2, 198887.3]]),
    st([[109242.3, 198890.8], [109242.3, 198893.1]]),
    st([[109242.3, 198893.1], [109242.2, 198900]]),
  ], 3, 4);
  // Walk from the street's upper end to its lower: every piece left must be joined to the next.
  const at = new Map();
  for (const s of drawn) for (const p of [s.path[0], s.path.at(-1)]) {
    const k = p.join();
    at.set(k, [...(at.get(k) ?? []), s]);
  }
  const seen = new Set([drawn[0].path[0].join()]);
  for (let grown = true; grown;) {
    grown = false;
    for (const s of drawn) {
      const [a, b] = [s.path[0].join(), s.path.at(-1).join()];
      if (seen.has(a) !== seen.has(b)) { seen.add(a); seen.add(b); grown = true; }
    }
  }
  assert.ok(seen.has([109242.2, 198900].join()), 'the street still runs from its upper end to its lower');
});

test('a turnaround loop carries only the routes that go round it, not those on a block of its stem', () => {
  const street = (cls, routes, coords) => line({ mode: 'bus', cls, routes, n: 1, hw: 15, zoom: 'far' }, coords);
  const drawn = busStreets(all([
    street('c15', '42 28', [at(33, 3), at(100, 3)]), street('c15', '42 28', [at(100, 3), at(200, 3)]),
    street('c15', '42 28', [at(33, 3), at(33, -2)]),
    // Route 28 turns round a slim loop; route 42 is only on the five pixels from its corner.
    street('c15', '28', [at(33, -2), at(15, -1), at(-5, 0), at(15, 2), at(33, 3)]),
  ]), sheet);
  const west = drawn.filter((s) => s.path.some((p) => p[0] - origin[0] < 25));
  assert.ok(west.length, 'the loop is drawn');
  assert.ok(west.every((s) => !s.routes.split(' ').includes('42')), 'route 42 is not drawn round the loop');
});

test('a short end that leads nowhere is not drawn, however many pieces it is in; a long one and one at a hall are', () => {
  const wall = { ring: [[300, 20], [320, 20], [320, 40], [300, 40], [300, 20]] };
  const drawn = pruned([
    st([[0, 0], [100, 0]]), st([[100, 0], [200, 0]]), st([[200, 0], [300, 0]]), st([[0, 0], [0, 100]]), st([[300, 0], [300, -100]]),
    // A stub in two pieces off the first corner, twelve pixels in all.
    st([[100, 0], [100, 6]]), st([[100, 6], [104, 12]], { routes: 'stub' }),
    // A route's real end, and a few steps to a hall's wall.
    st([[200, 0], [200, 60]], { routes: 'end' }),
    st([[300, 0], [300, 20]], { routes: 'hall' }),
  ], 25, [wall]);
  assert.ok(!drawn.some((s) => s.path.some((p) => p[0] > 99 && p[0] < 105 && p[1] > 1)), 'the stub is gone, both pieces');
  assert.ok(drawn.some((s) => s.routes === 'end'), 'a long end stays');
  assert.ok(drawn.some((s) => s.routes === 'hall'), 'so does a short one that reaches a hall');
});

test('a turnaround drawn as a loop too slim to see into is one street out to its end; a round one stays a loop', () => {
  const slim = st([[0, 0], [40, 2], [80, 2], [84, 0], [80, -2], [40, -2], [0, 0]]);
  const round = st([[0, 100], [30, 80], [60, 100], [30, 120], [0, 100]]);
  const [stick, loop] = unlooped([slim, round], 6, 10);
  assert.ok(stick.path.every((p) => Math.abs(p[1]) < 0.5), 'the slim loop is drawn down its middle');
  assert.ok(Math.abs(length(stick.path) - 84) < 3 && Math.hypot(stick.path[0][0] - stick.path.at(-1)[0], stick.path[0][1] - stick.path.at(-1)[1]) > 80, 'as one street, not out and back');
  assert.equal(loop, round);
});

test('a street folded into a near one gives it its routes only where the two run together, not along the whole of it', () => {
  const street = (cls, routes, coords) => line({ mode: 'bus', cls, routes, n: 1, hw: 15, zoom: 'far' }, coords);
  // Route 2 comes in, runs a block four pixels beside the street route 1 runs the length of, and leaves again (#136).
  const drawn = busStreets(all([
    street('c15', '1', [at(0, 0), at(600, 0)]),
    street('c60', '2', [at(250, 80), at(250, 4)]),
    street('c60', '2', [at(250, 4), at(350, 4)]),
    street('c60', '2', [at(350, 4), at(350, 80)]),
  ]), sheet);
  const on = (x) => drawn.filter((s) => s.path.some((p) => Math.abs(p[1] - origin[1]) < 1) && length(s.path) > 0 &&
    Math.min(...s.path.map((p) => p[0] - origin[0])) <= x && Math.max(...s.path.map((p) => p[0] - origin[0])) >= x);
  for (const x of [50, 150, 450, 550]) assert.deepEqual(on(x).flatMap((s) => s.routes.split(' ')), ['1'], `only route 1 at ${x}`);
  assert.deepEqual(on(300).flatMap((s) => s.routes.split(' ')).sort(), ['1', '2'], 'both where they run together');
});

test('two near streets tied by short links are drawn as one, and a small square block between through streets is kept', () => {
  const street = (cls, routes, coords) => line({ mode: 'bus', cls, routes, n: 1, hw: 15, zoom: 'far' }, coords);
  // A ladder on the opening sheet: two streets five pixels apart, a link between them every sixty.
  const wide = SHEETS.find((s) => s.opens);
  const o = toPx([-105, 39.75], wide.zoom);
  const to = (x, y) => toLonLat([o[0] + x, o[1] + y], wide.zoom);
  const ladder = busStreets(all([
    street('c15', '1', [to(0, 0), to(300, 0)]),
    street('c30', '2', [to(30, 5), to(270, 5)]),
    ...[60, 120, 180, 240].map((x) => street('c30', '2', [to(x, 0), to(x, 5)])),
  ]), wide);
  assert.ok(ladder.filter((s) => s.path.some((p) => p[0] - o[0] > 62 && p[0] - o[0] < 238)).every((s) => s.path.every((p) => Math.abs(p[1] - o[1]) < 1)), 'between the links one line is drawn, the busier street');
  assert.ok(ladder.some((s) => s.routes.split(' ').includes('2') && s.routes.split(' ').includes('1')), 'and it carries the routes of both');
  // A block of streets that all carry on past it, twelve pixels square.
  const block = busStreets(all([
    street('c15', '1', [at(0, 0), at(200, 0)]), street('c15', '2', [at(0, 12), at(200, 12)]),
    street('c15', '3', [at(94, -100), at(94, 100)]), street('c15', '4', [at(106, -100), at(106, 100)]),
  ]), sheet);
  for (const [x, y] of [[94, 0], [106, 0], [94, 12], [106, 12]]) assert.equal(meets(block, [origin[0] + x, origin[1] + y]), 4, 'each corner of the block is still a crossing');
});

test("a hall is drawn as a squared room over the same ground, and no street is drawn inside it", () => {
  // A surveyed outline with a notch and a slanted corner.
  const ring = [[0, 0], [60, 0], [60, 12], [52, 12], [52, 20], [8, 24], [0, 20], [0, 0]];
  const room = squared(ring);
  const area = (r) => Math.abs(r.slice(1).reduce((n, p, i) => n + r[i][0] * p[1] - p[0] * r[i][1], 0)) / 2;
  assert.equal(room.length, 5);
  for (let i = 1; i < 4; i++) {
    const [a, b, c] = [room[i - 1], room[i], room[i + 1]];
    assert.ok(Math.abs((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) < 1e-6, 'every corner is square');
  }
  assert.ok(Math.abs(area(room) - area(ring)) < 1, 'it covers as much ground');
  const square = [[0, 0], [40, 0], [40, 20], [0, 20], [0, 0]];
  assert.ok(squared(square).every((p) => square.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6)), 'a room already square is drawn as it is');
  const terminals = all([hall(1, [at3(100, -10), at3(160, -10), at3(160, 10), at3(100, 10)])]);
  const walls = halls(terminals, near);
  const street = (routes, coords) => line({ mode: 'bus', cls: 'c15', routes, n: 1, hw: 15, zoom: 'near' }, coords);
  // Two streets meet inside the hall; a third runs on through it.
  const drawn = busStreets(all([street('1', [at3(0, 0), at3(130, 0)]), street('2', [at3(130, -80), at3(130, 0)]), street('3', [at3(150, -80), at3(150, 80)])]), near, walls);
  const inside = (p) => p[0] - origin3[0] > 101 && p[0] - origin3[0] < 159 && Math.abs(p[1] - origin3[1]) < 9;
  assert.ok(!drawn.filter((s) => s.routes !== '3').some((s) => resample(s.path, 1).some(inside)), 'streets that go indoors stop at the walls');
  assert.equal(drawn.filter((s) => s.routes !== '3' && [s.path[0], s.path.at(-1)].some((p) => nearest(walls[0].ring, p).d < 0.5)).length, 2, 'each on the side it comes from');
  const through = drawn.filter((s) => s.routes === '3');
  assert.equal(through.length, 2, 'the street that runs through is cut at both walls');
  assert.ok(!through.some((s) => resample(s.path, 1).some(inside)), 'and nothing of it is drawn in the room');
  assert.ok(through.every((s) => [s.path[0], s.path.at(-1)].some((p) => nearest(walls[0].ring, p).d < 0.5)), 'each half ends on its wall');
  // One that only clips a corner of the room is left whole.
  const clip = busStreets(all([street('4', [at3(175, 7), at3(140, -28)])]), near, walls);
  assert.equal(clip.length, 1);
  assert.ok(Math.abs(length(clip[0].path) - 35 * Math.SQRT2) < 1, 'a street over a corner is whole');
});

test('a knot gathered to a point beside a street going through does not bend that street', () => {
  const street = (cls, routes, coords) => line({ mode: 'bus', cls, routes, n: 1, hw: 15, zoom: 'near' }, coords);
  const drawn = busStreets(all([
    street('c5', '1', [at3(0, -100), at3(0, 0)]), street('c5', '1', [at3(0, 0), at3(0, 100)]),
    // A turnaround a few pixels round hangs off the street, and a quiet street runs into it.
    street('c60', '2', [at3(0, 0), at3(9, -5)]), street('c60', '2', [at3(9, -5), at3(9, 5)]), street('c60', '2', [at3(9, 5), at3(0, 0)]),
    street('c60', '2', [at3(9, -5), at3(80, -5)]),
  ]), near);
  const main = drawn.filter((s) => s.cls === 'c5');
  assert.ok(main.every((s) => s.path.every((p) => Math.abs(p[0] - origin3[0]) < 0.5)), 'the street is as straight as before');
  const quiet = drawn.filter((s) => s.cls === 'c60');
  assert.equal(quiet.length, 1, 'the turnaround is a point');
  assert.ok(Math.min(...[quiet[0].path[0], quiet[0].path.at(-1)].map((p) => Math.hypot(p[0] - origin3[0], p[1] - origin3[1]))) < 1, 'on the street, where the quiet street now ends');
});

test('route numbers are set beside their street, clear of its ink, on every sheet that has them', async () => {
  const { sheetStyle, BUS_WIDTH, NUMBER_SIZE, numberOffset } = await import('../public/js/sheets/style.js');
  for (const theme of ['light', 'dark']) {
    const layers = sheetStyle(theme).layers.filter((l) => l.id.includes('bus-number'));
    assert.equal(layers.length, 6, 'sheets 2 to 4 number their streets, plain lists and homeless ones (#321)');
    for (const l of layers) assert.ok(l.layout['text-offset'], 'each sets its numbers off the line');
  }
  for (const n of [2, 3, 4]) for (const [cls, width] of Object.entries(BUS_WIDTH[n])) {
    // Half the figures' height is about a third of the type size; the rest must clear the line.
    const clear = -numberOffset(n, width) * NUMBER_SIZE[n] - 0.36 * NUMBER_SIZE[n];
    assert.ok(clear >= width / 2 + 1, `sheet ${n} ${cls}: the figures clear the street by a pixel`);
  }
});

test('in the dark a hall stands off the ground and the buildings round it', async () => {
  const { PALETTES } = await import('../public/js/sheets/style.js');
  const lum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  for (const theme of ['light', 'dark']) {
    const c = PALETTES[theme];
    assert.ok(ratio(c.hall, c.building) >= 1.15 && ratio(c.hall, c.ground) >= 1.15, `${theme}: the hall reads as a room`);
    assert.ok(ratio(c.hallEdge, c.hall) >= 1.8, `${theme}: its wall reads`);
  }
});

test('a street that stops short of a slanted wall carries straight on to it, not round to its nearest point', () => {
  // A hall set on the diagonal; the street runs east and stops a few pixels short of its slanted wall.
  const walls = halls(all([hall(1, [at3(100, 0), at3(130, -30), at3(160, 0), at3(130, 30)])]), near);
  const street = line({ mode: 'bus', cls: 'c5', routes: '1', n: 1, hw: 5, zoom: 'near' }, [at3(0, -8), at3(101, -8)]);
  const [drawn] = busStreets(all([street]), near, walls);
  const tip = drawn.path.at(-1);
  assert.ok(nearest(walls[0].ring, tip).d < 0.5, 'it ends on the wall');
  assert.ok(drawn.path.every((p) => Math.abs(p[1] - origin3[1] + 8) < 0.5), 'without turning to meet it');
});

test('a street that meets a cross street at two corners a little apart goes straight across at one', () => {
  // Colfax-like: the west half comes into the cross street at y 0, the east half at y 4, with a
  // hook into each corner; the cross street's link between them is busier-than-nothing but quiet.
  const west = st([[-200, 0], [-20, 0], [-6, -3], [0, 0]], { cls: 'c10', routes: '15 16' });
  const east = st([[0, 4], [6, 7], [20, 4], [200, 4]], { cls: 'c10', routes: '15' });
  const link = st([[0, 0], [0, 4]], { cls: 'c30', routes: '0' });
  const north = st([[0, -150], [0, 0]], { cls: 'c30', routes: '0' });
  const south = st([[0, 4], [0, 150]], { cls: 'c30', routes: '0' });
  const out = unjogged([west, east, link, north, south], 18);
  assert.ok(!out.some((s) => s.routes === '0' && length(s.path) < 10), 'the link between the two corners is not drawn');
  const [w, e] = [out.find((s) => s.routes === '15 16'), out.find((s) => s.routes === '15')];
  assert.deepEqual(w.path.at(-1), e.path[0], 'both halves meet at one corner');
  const corner = w.path.at(-1);
  for (const p of [...w.path.slice(0, -1), ...e.path.slice(1)]) {
    assert.ok(Math.hypot(p[0] - corner[0], p[1] - corner[1]) > 30, 'and each runs straight into it, no hook left');
  }
  const crossing = out.filter((s) => s.routes === '0');
  assert.equal(crossing.length, 2, 'the cross street stays, in its two pieces');
  const quiet = unjogged([st([[-200, 0], [0, 0]], { cls: 'c60', routes: '9' }), st([[0, 4], [200, 4]], { cls: 'c60', routes: '9' }), st([[0, 0], [0, 4]], { cls: 'c10', routes: '0' }), north, south], 18);
  assert.equal(quiet.length, 5, 'but not where the link is busier than the halves');
  // A ladder: two streets side by side, each carrying on past the rung that ties them.
  const ladder = unjogged([
    st([[-200, 0], [0, 0]], { cls: 'c10', routes: '8' }), st([[0, 0], [200, 0]], { cls: 'c10', routes: '8' }),
    st([[-200, 6], [0, 6]], { cls: 'c10', routes: '8' }), st([[0, 6], [200, 6]], { cls: 'c10', routes: '8' }),
    st([[0, 0], [0, 6]], { cls: 'c30', routes: '0' }),
  ], 18);
  assert.equal(ladder.length, 5, 'nor where the two are streets of a ladder that carry on past the rung');
  assert.ok(ladder.every((s) => s.path.every((p) => p[1] === 0 || p[1] === 6 || s.routes === '0')), 'which stay where they are');
});

test('along a street nothing else meets, a short stretch a class apart takes its neighbour\'s weight; a long one stays', () => {
  const hub = [[[0, 0], [0, -80]], [[0, 0], [80, 0]]].map((p) => st(p, { cls: 'c10', routes: '5' }));
  const out = evened([
    st([[-120, 0], [-14, 0]], { cls: 'c30', routes: '1 6 10' }),
    st([[-14, 0], [-9, 0]], { cls: 'c15', routes: '1 6 10' }),
    st([[-9, 0], [0, 0]], { cls: 'c15', routes: '1 6 9 10' }),
    ...hub,
  ], 32);
  assert.ok(out.filter((s) => s.path[0][0] < 0).every((s) => s.cls === 'c30'), 'the tick into the corner is the pale street\'s weight');
  const real = evened([
    st([[0, 100], [100, 100]], { cls: 'c10', routes: '2 3' }),
    st([[100, 100], [200, 100]], { cls: 'c30', routes: '2' }),
  ], 32);
  assert.deepEqual(real.map((s) => s.cls), ['c10', 'c30'], 'a change of service over a long stretch is kept');
});

test('a quiet piece between two pieces of one frequent line, on their routes, takes their weight: no break in an express line', () => {
  // US 36 at an interchange on the opening sheet: a few pixels of the crossing street's weight
  // sit between two short pieces of the express line, and each would otherwise be taken for a tick.
  const out = evened([
    st([[0, 0], [8, 0]], { cls: 'c15', routes: 'FF LD1 80' }),
    st([[8, 0], [12, 0]], { cls: 'c60', routes: '80' }),
    st([[12, 0], [19, 0]], { cls: 'c15', routes: 'FF LD1 80' }),
  ], 32);
  assert.deepEqual(out.map((s) => s.cls), ['c15', 'c15', 'c15'], 'the express line is drawn whole');
  assert.ok(String(out[1].routes).split(' ').includes('FF'), 'and is named as that line across the gap');
  // ...but a quiet piece with a route the line does not carry is a real change, and a short heavy
  // piece at the end of a quiet street still loses its tick.
  const other = evened([
    st([[0, 0], [8, 0]], { cls: 'c15', routes: 'FF' }),
    st([[8, 0], [12, 0]], { cls: 'c60', routes: '9' }),
    st([[12, 0], [19, 0]], { cls: 'c15', routes: 'FF' }),
  ], 32);
  assert.ok(other[1].cls === 'c60', 'a piece of other routes is not made an express line');
});

test('a slim loop whose way back wanders longer than its way out, with a small bulge, is still one street out to a round end', () => {
  // Out along y = 0; back along y = 3 with a bulge to y = 9 for six pixels and a few extra
  // yards of wander; a round turnaround at the far end.
  const out = [[0, 0], [200, 0]];
  const turn = [[215, -12], [230, 0], [215, 14]];
  const back = [[200, 3], [144, 3], [140, 9], [136, 9], [132, 3], [80, 3], [70, 6], [60, 3], [0, 0]];
  const [stick, eye] = unlooped([st([...out, ...turn, ...back])], 6, 10);
  assert.ok(eye, 'the round end stays a loop');
  assert.ok(stick.path.every((p) => p[1] > -1 && p[1] < 5), 'the way out and back are one street down the middle, bulge and all');
  assert.ok(length(stick.path) > 180, 'out to where the loop opens');
});

test('a route number never sits on a stop: each stop holds its ground, placed before the numbers', async () => {
  const { sheetStyle, STOP_RING, STOP_ROOM } = await import('../public/js/sheets/style.js');
  for (const theme of ['light', 'dark']) {
    const layers = sheetStyle(theme).layers;
    const isStop = (l) => JSON.stringify(l.filter) === JSON.stringify(['==', ['get', 'kind'], 'stop']);
    const rings = layers.filter((l) => /^stop-\d+$/.test(l.id) && l.type === 'circle');
    assert.ok(rings.length, 'the closest sheet rings its stops');
    for (const ring of rings) {
      const n = ring.id.split('-').pop();
      const keep = layers.findIndex((l) => l.id === `keep-off-stop-${n}`);
      const numbers = layers.findIndex((l) => l.id === `bus-number-${n}`);
      assert.ok(keep > numbers && numbers >= 0, `sheet ${n}: the stops' marks are placed first (MapLibre places the last layer first)`);
      const k = layers[keep];
      assert.ok(isStop(k) && k.source === ring.source);
      assert.ok(k.layout['text-allow-overlap'] && !k.layout['text-ignore-placement'], 'the mark is always there and keeps others off');
      assert.ok(k.layout['text-size'] >= 2 * (STOP_RING.radius + STOP_RING.stroke / 2), 'the mark covers the whole ring');
      assert.equal(plain(ring.paint['circle-radius']), STOP_RING.radius);
    }
    assert.ok(rings.length && STOP_ROOM > 0);
  }
});

test('bus streets are three steps of one blue in the hue the rail colours leave free; each frequent street a band under every rail line with a spine down it', async () => {
  const { PALETTES, BUS_STEP, BUS_SPINE, railInk, busInk, busWash, busHue } = await import('../public/js/sheets/style.js');
  const { contrast, toOklch } = await import('../public/js/color.js');
  // Every tier stands at least 3:1 against the ground (#585); against a road
  // too is bus-tier-contrast.test.mjs's assertion, road being the binding case.
  const least = { light: 3, dark: 3 };
  // Line colours as RTD gives them; the rule must hold for any of them.
  const colors = ['#57C1E9', '#4E9D2D', '#F79239', '#552683', '#F6B221', '#9F26B5', '#C4D600', '#B71318', '#009DAA'];
  const deg = (a, b) => { const d = Math.abs(a - b) * 180 / Math.PI % 360; return Math.min(d, 360 - d); };
  const h = busHue(colors);
  for (const color of colors) assert.ok(deg(h, toOklch(color)[2]) >= 30, `the bus hue keeps 30 degrees off ${color} (${deg(h, toOklch(color)[2]).toFixed(0)})`);
  assert.ok(deg(busHue(['#57C1E9', '#000000', '#ffffff', '#888888']), toOklch('#57C1E9')[2]) > 90, 'greys do not count as hues');
  for (const theme of ['light', 'dark']) {
    const c = PALETTES[theme];
    const ink = busInk(theme, 2, colors);
    const steps = [0, 1, 2].map((s) => Object.entries(BUS_STEP).filter(([, k]) => k === s).map(([cls]) => ink[cls]));
    for (const step of steps) assert.equal(new Set(step).size, 1, `${theme}: the classes in a step share one ink`);
    for (const x of Object.values(ink)) assert.ok(deg(toOklch(x)[2], h) < 8, `${theme}: ${x} is in the bus hue`);
    const [q, m, t] = steps.map((step) => contrast(step[0], c.ground));
    assert.ok(q >= least[theme], `${theme}: the quietest street reads (${q.toFixed(2)})`);
    assert.ok(m >= q * 1.25 && t >= m * 1.25, `${theme}: each step stands above the one below (${[q, m, t].map((x) => x.toFixed(2))})`);
    if (theme === 'dark') assert.ok(t < contrast(c.mark, c.ground) / 2, 'dark: no bus street comes near the white of station marks');
    const wash = busWash(theme, colors);
    assert.deepEqual(Object.keys(wash).sort(), ['c10', 'c15', 'c3', 'c5'], `${theme}: only the frequent steps have a band`);
    const [bm, bt] = [wash.c15, wash.c10].map((x) => contrast(x, c.ground));
    assert.ok(bt > bm && bm > 1.3, `${theme}: the bands read, the busier stronger (${bm.toFixed(2)}, ${bt.toFixed(2)})`);
    assert.ok(BUS_SPINE.mid < 0.5 && BUS_SPINE.top < 0.5, 'a spine is under half its band');
    for (const color of colors) {
      const r = railInk(theme, color);
      // A cased line stands off the ground by its casing.
      const stands = contrast(r.casing ?? r.line, c.ground);
      assert.ok(stands > bt * 1.1, `${theme} ${color}: rail stands above the busiest band (${stands.toFixed(2)} against ${bt.toFixed(2)})`);
      if (r.casing) assert.equal(r.line, color, `${theme} ${color}: a cased line keeps RTD's colour`);
      if (theme === 'dark') assert.ok(!r.casing, 'in the dark a line is lifted, not cased');
    }
  }
});

test('the opening sheet draws its quiet step fainter than the quiet step elsewhere, still above the ground', async () => {
  const { PALETTES, busInk } = await import('../public/js/sheets/style.js');
  const { contrast } = await import('../public/js/color.js');
  for (const theme of ['light', 'dark']) {
    const c = PALETTES[theme];
    const [one, two] = [busInk(theme, 1), busInk(theme, 2)];
    assert.equal(one.c15, two.c15, `${theme}: only the quiet step changes`);
    assert.equal(one.c10, two.c10, `${theme}: only the quiet step changes`);
    const faint = contrast(one.c60, c.ground);
    assert.ok(faint < contrast(two.c60, c.ground) && faint >= 1.6, `${theme}: fainter, still seen (${faint.toFixed(2)})`);
  }
  const { sheetStyle } = await import('../public/js/sheets/style.js');
  const { evaluate } = await import('../public/js/evaluate.js');
  const bus1 = sheetStyle('dark').layers.find((l) => l.id === 'bus-1').paint['line-color'];
  assert.equal(evaluate(bus1, { props: { cls: 'c60' }, state: { bus: '', rail: '' } }), busInk('dark', 1).c60, 'sheet 1 paints it');
});

test('the express is drawn as any bus street of its frequency, in rose: same band, spine, widths and order, no casing or station dots', async () => {
  const { sheetStyle, busInk, expressInk, expressWash, busWash, EXPRESS_HUE, PALETTES, railInk } = await import('../public/js/sheets/style.js');
  const { toOklch, contrast } = await import('../public/js/color.js');
  const { evaluate } = await import('../public/js/evaluate.js');
  const colors = ['#57C1E9', '#4E9D2D', '#F79239', '#552683', '#F6B221', '#9F26B5', '#C4D600', '#B71318', '#009DAA'];
  const deg = (a, b) => { const d = Math.abs(a - b) * 180 / Math.PI % 360; return Math.min(d, 360 - d); };
  for (const color of colors) assert.ok(deg((EXPRESS_HUE * Math.PI) / 180, toOklch(color)[2]) >= 30, `rose keeps 30 degrees off ${color}`);
  for (const theme of ['light', 'dark']) {
    const layers = sheetStyle(theme, [], colors).layers;
    assert.ok(!layers.some((l) => /^brt|^express(?!-shield-)/.test(l.id) || (l.type === 'circle' && /express/.test(JSON.stringify(l.filter)))), `${theme}: no casing or dots of its own, only its shield`);
    const paint = (id, cls, express) => evaluate(layers.find((l) => l.id === id).paint['line-color'], { props: { cls, ...(express ? { express: true } : {}) }, state: { bus: '', rail: '' } });
    const [blue, rose] = [busInk(theme, 2, colors), expressInk(theme, 2)];
    for (const cls of ['c60', 'c15', 'c10', 'c5']) {
      assert.equal(paint('bus-2', cls, false), { ...blue, ...busWash(theme, colors) }[cls], `${theme} ${cls}: a bus street in blue`);
      assert.equal(paint('bus-2', cls, true), { ...rose, ...expressWash(theme) }[cls], `${theme} ${cls}: an express street in rose`);
      assert.deepEqual(toOklch(rose[cls]).slice(0, 1).map((x) => x.toFixed(2)), toOklch(blue[cls]).slice(0, 1).map((x) => x.toFixed(2)), `${theme} ${cls}: only the hue changes`);
    }
    assert.equal(paint('bus-spine-2', 'c10', true), rose.c10, `${theme}: its spine in rose`);
    const g = PALETTES[theme].ground;
    const band = contrast(expressWash(theme).c10, g);
    for (const color of colors) {
      const r = railInk(theme, color);
      assert.ok(contrast(r.casing ?? r.line, g) > band * 1.1, `${theme} ${color}: rail stands above an express band`);
    }
  }
});

test('the build finds the express by RTD\'s route category, not a route list', () => {
  const routes = { features: [
    { properties: { route: 'FF1', category: 'BUS RAPID TRANSIT' } }, { properties: { route: '15', category: 'METRO LOCAL' } }, { properties: { route: 'A', category: 'COMMUTER RAIL' } }] };
  const express = expressRoutes(routes);
  assert.deepEqual([...express], ['FF1']);
  assert.ok(isExpress('15 FF1', express) && isExpress('15, FF1', express) && !isExpress('15 15L', express));
});

test('the build finds the airport buses by RTD\'s route category, not a route list', () => {
  const routes = { features: [
    { properties: { route: 'AT', category: 'SKYRIDE' } }, { properties: { route: 'AB', category: ' SkyRide ' } }, { properties: { route: 'FF1', category: 'BUS RAPID TRANSIT' } }, { properties: { route: '15', category: 'METRO LOCAL' } }] };
  assert.deepEqual([...airportRoutes(routes)].sort(), ['AB', 'AT']);
});

test('an airport route gets one plane on a stretch, on a straight clear of stops and bends', () => {
  const s4 = SHEETS.find((s) => s.id === 4);
  const o4 = toPx([-105, 39.75], s4.zoom);
  const at4 = (x, y) => toLonLat([o4[0] + x, o4[1] + y], s4.zoom);
  const street = (routes, coords) => line({ mode: 'bus', cls: 'c15', routes, n: 1, hw: 15 }, coords);
  const routes = all([
    line({ mode: 'bus', route: 'AB', category: 'SKYRIDE' }, [at4(0, 0), at4(500, 80)]),
    line({ mode: 'bus', route: '15', category: 'METRO LOCAL' }, [at4(0, 200), at4(600, 200)]),
  ]);
  const stops = all([
    point({ name: 'A & 1', lines: 'AB' }, at4(20, 0)),
    point({ name: 'A & 2', lines: 'AB' }, at4(120, 0)),
    point({ name: 'A & 3', lines: 'AB' }, at4(350, 80)),
    point({ name: 'B & 1', lines: '15' }, at4(20, 200)),
  ]);
  const streets = all([
    street('AB', [at4(0, 0), at4(100, 0)]),
    street('AB', [at4(100, 0), at4(100, 80)]),
    street('AB', [at4(100, 80), at4(500, 80)]),
    street('15', [at4(0, 200), at4(600, 200)]),
  ]);
  const drawn = drawSheet({ routes, stations: all([]), streets, terminals: null, stops }, s4).features;
  const planes = drawn.filter((f) => f.properties.kind === 'airport-plane');
  assert.equal(planes.length, 1, 'one plane for the route, not one for each street piece');
  const [x, y] = toPx(planes[0].geometry.coordinates, s4.zoom);
  assert.ok(Math.abs(y - (o4[1] + 80)) < 1, 'on the long straight, not the bend');
  assert.ok(x - o4[0] > 110 && x - o4[0] < 490, 'between the bend and the far end');
  assert.ok(Math.abs(x - (o4[0] + 350)) > 20, 'clear of a stop');
});

test('an airport plane is found on a finely segmented straight, a short stretch, an approximate join, and each disconnected stretch (#596, #663 review)', () => {
  const s4 = SHEETS.find((s) => s.id === 4);
  const o4 = toPx([-105, 39.75], s4.zoom);
  const at4 = (x, y) => toLonLat([o4[0] + x, o4[1] + y], s4.zoom);
  const street = (routes, coords) => line({ mode: 'bus', cls: 'c15', routes, n: 1, hw: 15 }, coords);
  const planeCount = (streets, stops) => {
    const routes = all([line({ mode: 'bus', route: 'AB', category: 'SKYRIDE' }, [at4(0, 0), at4(500, 80)])]);
    return drawSheet({ routes, stations: all([]), streets, terminals: null, stops }, s4).features
      .filter((f) => f.properties.kind === 'airport-plane').length;
  };
  const stop = (name, x, y) => point({ name, lines: 'AB' }, at4(x, y));
  // A 400px straight built from 10px pieces: no single segment is long, but
  // the run is. The old vertex-to-vertex rule found no candidate at all.
  const fine = Array.from({ length: 41 }, (_, i) => at4(i * 10, 0));
  assert.equal(planeCount(all([street('AB', fine)]), all([stop('F1', 20, 0), stop('F2', 380, 0)])), 1, 'finely segmented straight gets its plane');
  // A short stretch (60px total, stops close by): nothing passes every hard
  // threshold, yet the drawn stretch must still be marked, not vanish.
  assert.equal(planeCount(all([street('AB', [at4(0, 400), at4(60, 400)])]), all([stop('S1', 5, 400), stop('S2', 55, 400)])), 1, 'short stretch still gets a plane (fallback)');
  // Pieces meeting with a 5px gap (trimmed at a junction) are one stretch.
  assert.equal(planeCount(all([street('AB', [at4(0, 800), at4(200, 800)]), street('AB', [at4(205, 800), at4(500, 800)])]),
    all([stop('J1', 20, 800), stop('J2', 480, 800)])), 1, 'approximate join is one stretch');
  // Two stretches far apart are two stretches: two planes.
  assert.equal(planeCount(all([street('AB', [at4(0, 1200), at4(300, 1200)]), street('AB', [at4(0, 2000), at4(300, 2000)])]),
    all([stop('D1', 20, 1200), stop('D2', 280, 1200), stop('D3', 20, 2000), stop('D4', 280, 2000)])), 2, 'disconnected stretches get a plane each');
});

test('the airport buses are drawn as any bus street of their frequency, in indigo, with a plane; clear of the rail lines and the bus blue', async () => {
  const { sheetStyle, busInk, airportInk, airportWash, AIRPORT, airportQuietHue } = await import('../public/js/sheets/style.js');
  const { toOklch } = await import('../public/js/color.js');
  const { evaluate } = await import('../public/js/evaluate.js');
  const colors = ['#57C1E9', '#4E9D2D', '#F79239', '#552683', '#F6B221', '#9F26B5', '#C4D600', '#B71318', '#009DAA'];
  const deg = (a, b) => { const d = Math.abs(a - b) * 180 / Math.PI % 360; return Math.min(d, 360 - d); };
  const lab = (c) => { const [L, C, h] = toOklch(c); return [L, C * Math.cos(h), C * Math.sin(h)]; };
  const dE = (a, b) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));
  for (const color of colors) assert.ok(deg((AIRPORT.hue * Math.PI) / 180, toOklch(color)[2]) >= 20, `indigo keeps 20 degrees off ${color}`);
  for (const color of colors) assert.ok(deg(airportQuietHue(colors), toOklch(color)[2]) >= 25, `the quiet airport hue, derived from the rail colours, keeps 25 degrees off ${color}`);
  for (const theme of ['light', 'dark']) {
    const layers = sheetStyle(theme, [], colors).layers;
    const paint = (id, cls, props) => evaluate(layers.find((l) => l.id === id).paint['line-color'], { props: { cls, ...props }, state: { bus: '', rail: '' } });
    const [blue, air] = [busInk(theme, 2, colors), airportInk(theme, 2, colors)];
    for (const cls of ['c60', 'c15', 'c10']) {
      assert.equal(paint('bus-2', cls, { airport: true }), { ...air, ...airportWash(theme, colors) }[cls], `${theme} ${cls}: an airport street in indigo`);
      assert.equal(paint('bus-2', cls, { airport: true, express: true }), paint('bus-2', cls, { express: true }), `${theme} ${cls}: the express wins where both run`);
      assert.ok(dE(air[cls], blue[cls]) >= 0.045, `${theme} ${cls}: indigo tells from the bus blue`);
      assert.ok(dE(air[cls], '#552683') >= 0.09, `${theme} ${cls}: indigo tells from the E Line`);
    }
    assert.equal(paint('bus-spine-2', 'c10', { airport: true }), air.c10, `${theme}: its spine in indigo`);
    const plane = layers.find((l) => l.id === 'airport-plane-2');
    assert.equal(plane.layout['icon-image'], `airport-plane-${theme}`);
    assert.deepEqual(plane.layout['icon-rotate'], ['get', 'angle']);
    assert.equal(plane.layout['icon-rotation-alignment'], 'map');
    assert.equal(plane.layout['symbol-placement'], undefined, 'one point per stretch, not repeated along a line');
    const pair = layers.find((l) => l.id.startsWith('pair-plane'));
    assert.ok(pair, `${theme}: paired airport stretches get their offset plane`);
    assert.equal(pair.layout['icon-image'], `airport-plane-${theme}`);
    assert.deepEqual(pair.layout['icon-rotate'], ['get', 'angle']);
    assert.equal(pair.layout['icon-allow-overlap'], true);
    assert.ok(pair.layout['icon-offset'], `${theme}: the paired plane sits beside the express, on its own line`);
    assert.ok(evaluate(pair.filter, { props: { kind: 'airport-plane', acls: 'c15' }, state: { bus: '', rail: '' } }), `${theme}: pair-plane takes placed paired marks`);
    assert.ok(!evaluate(pair.filter, { props: { kind: 'airport-plane' }, state: { bus: '', rail: '' } }), `${theme}: pair-plane does not take plain marks`);
    assert.ok(evaluate(plane.filter, { props: { kind: 'airport-plane' }, state: { bus: '', rail: '' } }), `${theme}: airport-plane takes plain marks`);
    assert.ok(!evaluate(plane.filter, { props: { kind: 'bus', acls: 'c15' }, state: { bus: '', rail: '' } }), `${theme}: no plane is repeated along a bus line`);
    const dash = layers.find((l) => l.id === 'marked-dash-2');
    const on = (props) => evaluate(dash.filter, { props: { kind: 'bus-dash', ...props }, state: { bus: '', rail: '' } });
    // The build stamps the dash stitched per route from frequent segments only (kind 'bus-dash'),
    // so it runs continuous through junctions on top of the solid line; plain bus streets never carry it.
    assert.ok(on({ airport: true }) && on({ express: true }), `${theme}: frequent airport and express routes get the stitched dash`);
    assert.ok(!evaluate(dash.filter, { props: { kind: 'bus', cls: 'c10', express: true }, state: { bus: '', rail: '' } }), `${theme}: the dash is not stamped per street segment any more`);
    assert.ok(!evaluate(dash.filter, { props: { kind: 'bus', cls: 'c15', airport: true }, state: { bus: '', rail: '' } }), `${theme}: a plain bus street doesn't get the dash`);
  }
});

test('in the dark a lifted line keeps its hue and stays a strong colour: red stays red, not salmon', async () => {
  const { railInk } = await import('../public/js/sheets/style.js');
  const hsl = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const h = d === 0 ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    const l = (max + min) / 2;
    return { h: (h * 60 + 360) % 360, s: d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)) };
  };
  // Deep red, purple and magenta as RTD gives them: each lifted one is still that hue and as saturated.
  for (const color of ['#B71318', '#552683', '#9F26B5']) {
    const lifted = railInk('dark', color).line;
    const [a, b] = [hsl(color), hsl(lifted)];
    const dh = Math.min(Math.abs(a.h - b.h), 360 - Math.abs(a.h - b.h));
    assert.ok(dh < 12, `${color} -> ${lifted}: hue kept (${dh.toFixed(0)} degrees off)`);
    assert.ok(b.s >= 0.65, `${color} -> ${lifted}: still a strong colour (saturation ${b.s.toFixed(2)})`);
  }
  // Red is lifted only as far as a red can go: its green and blue stay well under its red.
  const red = railInk('dark', '#B71318').line;
  const [r, g] = [1, 3].map((i) => parseInt(red.slice(i, i + 2), 16));
  assert.ok(g < r * 0.35, `red stays red (${red})`);
});

test('the page inks each line from the colours the build found: pale ones cased in the light, dim ones lifted in the dark', async () => {
  const { sheetStyle, railInk } = await import('../public/js/sheets/style.js');
  const colors = ['#C4D600', '#552683'];
  const light = sheetStyle('light', [], colors).layers;
  const casing = light.filter((l) => l.id.startsWith('rail-casing'));
  assert.equal(casing.length, SHEETS.length, 'every sheet cases its pale lines');
  assert.deepEqual(casing[0].filter.at(-1), ['in', ['get', 'color'], ['literal', ['#C4D600']]], 'only the pale one');
  assert.ok(light.findIndex((l) => l.id === 'rail-casing-2') < light.findIndex((l) => l.id === 'rail-2'), 'under the line');
  const dark = sheetStyle('dark', [], colors).layers;
  assert.ok(!dark.some((l) => l.id.startsWith('rail-casing')));
  // With no route picked (style.js, PICKED), the line's own ink.
  const { evaluate } = await import('../public/js/evaluate.js');
  const unpicked = (expr, color) => evaluate(expr, { props: { color }, state: { bus: '', rail: '' } });
  const rail = dark.find((l) => l.id === 'rail-2').paint['line-color'];
  assert.equal(unpicked(rail, '#552683'), railInk('dark', '#552683').line, 'the dim purple is drawn lifted');
  assert.equal(unpicked(sheetStyle('dark').layers.find((l) => l.id === 'rail-2').paint['line-color'], '#123456'), '#123456', 'without the list, RTD\'s own colours');
});

test('bus widths: the frequent step as wide as rail, the busiest few a size up on sheets 1 to 3, the middle step under it, the quiet step as before; the frequent steps read by a spine', async () => {
  const { sheetStyle, BUS_WIDTH, BUS_STEP, MID_UNDER_TOP, BUSIEST, BUSIEST_OVER_RAIL } = await import('../public/js/sheets/style.js');
  for (const sheet of SHEETS) {
    const w = BUS_WIDTH[sheet.id];
    const steps = [0, 1, 2].map((s) => [...new Set(Object.entries(BUS_STEP).filter(([k, x]) => x === s && !BUSIEST.includes(k)).map(([cls]) => w[cls]))]);
    assert.ok(steps.every((x) => x.length === 1), `sheet ${sheet.id}: one width per step`);
    const [q, m, t] = steps.map((x) => x[0]);
    const rail = SIZES.rail[sheet.id];
    assert.ok(Math.abs(t - rail) < 0.01, `sheet ${sheet.id}: a bus every 10 minutes is as wide as rail`);
    for (const k of BUSIEST) {
      assert.equal(BUS_STEP[k], 2, `${k} is in the frequent step's grey`);
      assert.ok(Math.abs(w[k] - rail * BUSIEST_OVER_RAIL[sheet.id]) < 0.01, `sheet ${sheet.id}: ${k} is the busiest size`);
      if (sheet.id <= 3) assert.ok(w[k] >= 1.25 * t, `sheet ${sheet.id}: the busiest read a size up`);
    }
    for (const cls of Object.keys(w)) assert.ok(Math.abs(busWide(cls, sheet) - w[cls]) < 0.011, `sheet ${sheet.id}: the build places ${cls} at the page's width`);
    assert.ok(Math.abs(m - rail / MID_UNDER_TOP) < 0.01 && m > q, `sheet ${sheet.id}: the middle step sits between`);
    assert.ok(q >= 1, `sheet ${sheet.id}: no line under a pixel`);
    if (sheet.id <= 1) assert.ok(q <= 1.05, `sheet ${sheet.id}: the quiet step is a hairline on the two widest sheets`);
    else assert.ok(Math.abs(q - rail / 1.6 ** 2) < 0.01, `sheet ${sheet.id}: the quiet step is rail over 1.6 twice`);
  }
  for (const theme of ['dark', 'light']) {
    const spine = sheetStyle(theme).layers.find((l) => l.id === 'bus-spine-2');
    assert.ok(spine, `${theme}: the frequent steps carry a spine`);
    // The frequent list the spine admits (#11: the time-aware class expression may
    // name the quiet classes as its fallback, but admits only the frequent ones).
    const frequentList = JSON.stringify(spine.filter).match(/\["literal",\[([^\]]*)\]\]/)?.[1] ?? '';
    assert.ok(frequentList.includes('"c15"') && !frequentList.includes('"c30"') && !frequentList.includes('"c60"'), `${theme}: the quiet steps carry none`);
  }
});

test('a street that drifts a pixel or two through its corners is drawn straight, its cross streets with it; a real bend stays', () => {
  const colfax = { cls: 'c5', routes: '15' };
  const cross = { cls: 'c10', routes: '0' };
  const out = straightened([
    st([[-100, 2], [0, 2]], colfax),
    st([[0, 2], [15, 2], [30, 4]], colfax),
    st([[30, 4], [60, 5], [90, 4]], colfax),
    st([[90, 4], [200, 3]], colfax),
    st([[0, -80], [0, 2]], cross), st([[0, 2], [0, 80]], cross),
    st([[30, -80], [30, 4]], cross),
  ], SIZES.busStraight);
  const ys = out.slice(0, 4).flatMap((s) => s.path.map((p) => p[1]));
  const line = (x) => 2 + (x + 100) / 300;
  for (const s of out.slice(0, 4)) for (const p of s.path) assert.ok(Math.abs(p[1] - line(p[0])) < 0.01, `the street is one straight line (${ys.map((y) => y.toFixed(1))})`);
  assert.deepEqual(out[6].path.at(-1), out[1].path.at(-1), 'the cross street still ends on its corner');
  const bend = straightened([st([[0, 0], [50, 0]], colfax), st([[50, 0], [100, 8]], colfax), st([[100, 8], [150, 8]], colfax)], SIZES.busStraight);
  assert.deepEqual(bend[1].path, [[50, 0], [100, 8]], 'a real bend is kept');
});

test('a street that stops a short walk from a rail station, heading for it, is led on to the station', () => {
  const street = (routes, coords) => line({ mode: 'bus', cls: 'c15', routes, n: 1, hw: 15, zoom: 'near' }, coords);
  const px = (x, y) => [origin3[0] + x, origin3[1] + y];
  // A mark 12 px past the end of a street that runs at it, and another well behind a second street's end.
  const marks = [{ ends: [px(-4, -12), px(4, -12)], more: [] }, { ends: [px(296, 40), px(304, 40)], more: [] }];
  const drawn = busStreets(all([street('1', [at3(0, 200), at3(0, 0)]), street('2', [at3(300, 200), at3(300, 0)])]), near, [], marks);
  const one = drawn.find((s) => s.routes === '1');
  const two = drawn.find((s) => s.routes === '2');
  const end = (s) => [s.path[0], s.path.at(-1)].sort((a, b) => a[1] - b[1])[0];
  assert.ok(Math.hypot(end(one)[0] - origin3[0], end(one)[1] - origin3[1] + 12) < 0.5, 'the street ends on the mark');
  assert.ok(Math.abs(end(two)[1] - origin3[1]) < 0.5, 'a station behind the end is not reached back to');
  // The same street ending on a bus station's hall stays there: that is where its buses go.
  const hall = { id: 'h', ring: [px(-20, 0), px(20, 0), px(20, 6), px(-20, 6), px(-20, 0)] };
  const kept = busStreets(all([street('1', [at3(0, 200), at3(0, 0)])]), near, [hall], marks)[0];
  assert.ok(Math.min(...[kept.path[0], kept.path.at(-1)].map((p) => p[1] - origin3[1])) > -1, 'not led past the hall to the rail station');
});

test('route numbers go on the side of their street with room: not on a street that runs close beside it', async () => {
  // A street running up the screen has its upright figures read bottom to top: the side above them is its left.
  const right = st([[107, 300], [107, 0]]);
  const left = st([[100, 300], [100, 0]]);
  const far = st([[300, 300], [300, 0]]);
  assert.equal(labelSide(far, [far, left, right], 8.5), 1, 'with room above its figures, they go there');
  assert.equal(labelSide(right, [far, left, right], 8.5), -1, 'with a street close above, they go below');
  const squeezed = st([[114, 300], [114, 0]]);
  assert.equal(labelSide(right, [left, right, squeezed], 8.5), 0, 'with streets close both sides, the block is not labelled');
  // A street drawn straight down is read top to bottom (the page turns figures over only when a line runs leftward):
  // the side above its figures is its right, clear of the street on its left.
  assert.equal(labelSide(st([[107, 0], [107, 300]]), [left], 8.5), 1);
  assert.equal(labelSide(far, [far, left, right], 8.5, 1, null, -1), -1, 'a side chosen across zooms wins where it is clear, even though above is too');
  assert.equal(labelSide(right, [far, left, right], 8.5, 1, null, -1), -1, 'the chosen side below is also the only clear one');
  assert.equal(labelSide(right, [left, right, squeezed], 8.5, 1, null, -1), 0, 'a chosen side that is crowded here does not force lettering onto a street');
  assert.deepEqual(labelFeasibleSides(far, [far, left, right], 8.5), [1, -1], 'both sides are feasible where no street runs close');
  assert.deepEqual(labelFeasibleSides(right, [far, left, right], 8.5), [-1], 'only below is feasible beside a close street above');
  // A two-row stack takes a band twice as tall, and a street inside that band is under its figures
  // even where it falls between the probes the check used to sample: 7 px off the middle is not seen.
  assert.deepEqual(labelFeasibleSides(right, [far, left, right], 8.5, 2), [-1], 'a stack sees the street 7 px off, not only the samples of its band');
  const { sheetStyle } = await import('../public/js/sheets/style.js');
  const numbers = sheetStyle('dark').layers.find((l) => l.id === 'bus-number-2');
  const [, test, below, above] = numbers.layout['text-offset'];
  assert.deepEqual(test, ['==', ['get', 'side'], -1]);
  assert.equal(JSON.stringify(below).replace(/-/g, ''), JSON.stringify(above).replace(/-/g, ''), 'the same distance off the street either side');
});

test('a block too short for its numbers and some air before its cross streets is not labelled', () => {
  const street = (routes, coords) => line({ mode: 'bus', cls: 'c15', routes, n: 1, hw: 15, zoom: 'near' }, coords);
  const data = { routes: all([]), stations: all([]), terminals: null, streets: all([
    street('1', [at3(0, 0), at3(0, 400)]), street('2', [at3(9, 0), at3(9, 400)]), street('3', [at3(0, 200), at3(9, 200)]),
  ]) };
  const drawn = drawSheet(data, near).features;
  assert.ok(drawn.some((f) => f.properties.kind === 'bus' && f.properties.routes === '3'), 'the rung is drawn');
  const labels = drawn.filter((f) => f.properties.kind === 'bus-label').map((f) => f.properties.label);
  assert.ok(labels.includes('1') && labels.includes('2'), 'the long streets are labelled');
  assert.ok(!labels.includes('3'), 'but its number would overrun the streets at its ends');
});

test("a stop the build counted as a bus station's, or one only trains call at, is not ringed: the hall and the bar stand for it", async () => {
  const { busStops } = await import('../scripts/lib/sheets.mjs');
  const pt = (id, props) => ({ type: 'Feature', properties: { id, ...props }, geometry: { type: 'Point', coordinates: [0, 0] } });
  const stops = { features: [pt('street', { lines: '15 19' }), pt('gate', { lines: '15', terminal: 1 }), pt('track', { lines: 'A B' }), pt('both', { lines: 'A 15' }), pt('unserved', { lines: '' }), pt('unknown', {})] };
  const routes = { features: [{ properties: { mode: 'rail', route: 'A' } }, { properties: { mode: 'rail', route: 'B' } }, { properties: { mode: 'bus', route: '15' } }] };
  assert.deepEqual(busStops(stops, routes).map((f) => f.properties.id), ['street', 'both']);
  assert.deepEqual(busStops(null, routes), []);
});

test("a line's tail track past its last station is no part of it: the line ends at that station's bar", () => {
  // On the closest sheet a walk is hundreds of pixels; the track runs 120 px past the last station.
  const s4 = SHEETS.find((s) => s.id === 4);
  const o4 = toPx([-105, 39.75], s4.zoom);
  const at4 = (x, y) => toLonLat([o4[0] + x, o4[1] + y], s4.zoom);
  const rail = line({ mode: 'rail', route: 'A', color: '#57C1E9', slot: 0 }, [at4(-900, 0), at4(520, 0)]);
  const lines = railLines(all([rail]), s4);
  const marks = stationMarks(all([
    point({ id: 1, name: 'Mill', served: true, lines: 'A' }, at4(100, 0)),
    point({ id: 2, name: 'Yard', served: true, lines: 'A', end: true }, at4(400, 0)),
  ]), lines, s4);
  const path = lines[0].paths[0];
  const end = path[0][0] > path.at(-1)[0] ? path[0] : path.at(-1);
  assert.ok(Math.abs(end[0] - (o4[0] + 400)) < 1, `the line stops at the last station, not ${(end[0] - o4[0]).toFixed(0)}`);
  assert.equal(marks.length, 2);
  const begin = path[0][0] > path.at(-1)[0] ? path.at(-1) : path[0];
  assert.ok(begin[0] - o4[0] < -899, 'track running on farther than a walk is the line going on: it is kept');
});

test('lines that end at one bar coming in from either side meet back to back at one fat bar with a divider down it', async () => {
  // A from the west and B from the east both end at Mill.
  const lines = railLines(all([
    line({ mode: 'rail', route: 'A', color: '#57C1E9', slot: 0 }, [at(0, 0), at(150, 0)]),
    line({ mode: 'rail', route: 'B', color: '#4E9D2D', slot: 0 }, [at(300, 0), at(150, 0)]),
  ]), sheet);
  const marks = stationMarks(all([point({ id: 1, name: 'Mill', served: true, lines: 'A B', end: true }, at(150, 0))]), lines, sheet);
  assert.equal(marks.length, 1);
  assert.equal(marks[0].more.length, 0, 'one bar');
  assert.ok(marks[0].fat, 'drawn fat');
  assert.ok(marks[0].span < 0.5, 'no longer than the widest set: here one line each, so a round mark');
  // The letters under the name list each side's lines together, by letter, the side with the
  // first letter leading: not in the order the lines happen to lie across the bar.
  const many = railLines(all([
    ...[['W', 2], ['C', 1], ['E', 0]].map(([route, slot]) => line({ mode: 'rail', route, color: '#57C1E9', slot }, [at(0, 0), at(150, 0)])),
    ...[['G', 3], ['B', 2], ['N', 1], ['A', 0]].map(([route, slot]) => line({ mode: 'rail', route, color: '#4E9D2D', slot }, [at(300, 0), at(150, 0)])),
  ]), sheet);
  const hall = stationMarks(all([point({ id: 1, name: 'Mill', served: true, lines: 'A B C E G N W', end: true }, at(150, 0))]), many, sheet);
  assert.equal(hall[0].bars.flatMap((bar) => bar.ending).map((e) => e.route).join(''), 'ABGNCEW');
  // Lines ending from one side only keep a plain bar.
  const one = railLines(all([line({ mode: 'rail', route: 'A', color: '#57C1E9', slot: 0 }, [at(0, 0), at(150, 0)])]), sheet);
  assert.ok(!stationMarks(all([point({ id: 1, name: 'Mill', served: true, lines: 'A', end: true }, at(150, 0))]), one, sheet)[0].fat);
  const { sheetStyle } = await import('../public/js/sheets/style.js');
  for (const theme of ['light', 'dark']) {
    const ids = sheetStyle(theme).layers.map((l) => l.id);
    for (const { id: n } of SHEETS) assert.ok(ids.indexOf(`station-divider-${n}`) > ids.indexOf(`station-${n}`), `sheet ${n}: the divider lies on the bar`);
  }
});

test('a street that turns at a corner turns as a pen would: the bend is rounded, a street carrying straight on is not', () => {
  // A street turning north-east, a side street meeting its corner from the south, and a crossing that runs straight on.
  const out = filleted([
    st([[0, 0], [100, 0]]), st([[100, 0], [140, -20]]), st([[100, 0], [100, 100]]),
    st([[0, 200], [100, 200]]), st([[100, 200], [200, 200]]),
  ], 9);
  const [a, b, side, c, d] = out;
  assert.ok(Math.hypot(a.path.at(-1)[0] - 100, a.path.at(-1)[1]) > 1 && b.path.length > 2, 'the turn no longer meets at the sharp corner');
  assert.deepEqual(a.path.at(-1), b.path[0], 'its two pieces still meet');
  assert.deepEqual(side.path[0], a.path.at(-1), 'the side street ends on the curve');
  assert.ok(nearest([...a.path, ...b.path], [100, 0]).d > 1, 'the curve cuts inside the corner');
  assert.deepEqual([c.path.at(-1), d.path[0]], [[100, 200], [100, 200]], 'straight on: left as it is');
  assert.equal(c.path.length, 2);
});

test('on sheet 3 a corner is rounded on the ground, not most of a block: the curve stays off the corner by metres, not pixels (#516)', () => {
  // The filleted fixture above, drawn on the zoom-14 sheet: 6 px of turn radius is
  // ~22 m of street there, and most of a short downtown arm, so the curve left the
  // corner far behind and the line cut diagonally across the junction. Capped at
  // busCornerMetres (12 m, ~3 px here) the cut stays at the junction.
  const street = (routes, coords) => line({ mode: 'bus', cls: 'c15', routes, n: 2, hw: 15, zoom: 'near' }, coords);
  const data = { routes: all([]), stations: all([]), terminals: null, streets: all([
    street('1', [at3(0, 0), at3(100, 0)]), street('1', [at3(100, 0), at3(140, -20)]), street('2', [at3(100, 0), at3(100, 100)]),
  ]) };
  const bus = drawSheet(data, near).features.filter((f) => f.properties.kind === 'bus' && f.geometry.type === 'LineString');
  assert.ok(bus.length, 'the streets are drawn');
  const arms = [[[0, 0], [100, 0]], [[100, 0], [140, -20]], [[100, 0], [100, 100]]];
  let worst = 0;
  for (const f of bus) for (const c of f.geometry.coordinates) {
    const p = toPx(c, near.zoom).map((v, i) => v - origin3[i]);
    worst = Math.max(worst, Math.min(...arms.map(([a, b]) => nearest([a, b], p).d)));
  }
  assert.ok(worst < 1.2, `drawn line strays ${worst.toFixed(2)} px off its streets at the corner (uncapped 6 px radius it is over 2 px)`);
});

test('on sheet 3 a turnaround sweep stays within metres of its street, not the rail clearance in pixels (#516)', () => {
  // The sweep that smooths a turnaround bow is the drawing's own: bounded only
  // by the rail clearance (14.4 px at zoom 14, ~53 m) it redrew FreeRide at
  // Union half a block off the street it runs on. Bounded on the ground
  // (busSweepMetres), a bow whose sweep would stray farther keeps its own path.
  const street = (coords) => line({ mode: 'bus', cls: 'c15', routes: '1', n: 2, hw: 15, zoom: 'near' }, coords);
  // A bow close to its sweep: the sweep strays ~13 px from it, inside the old
  // 14.4 px rail-clearance bound but outside 20 m (~5 px) on the ground.
  const bow = [[0, 0], [-3, -20], [30, -45], [50, -55], [70, -48], [90, -25], [100, 0]];
  const data = { routes: all([]), stations: all([]), terminals: null, streets: all([
    street(bow.map(([x, y]) => at3(x, y))), street([[0, 0], [100, 0]].map(([x, y]) => at3(x, y))),
  ]) };
  const bus = drawSheet(data, near).features.filter((f) => f.properties.kind === 'bus' && f.geometry.type === 'LineString');
  assert.ok(bus.length, 'the streets are drawn');
  const arms = [bow, [[0, 0], [100, 0]]].flatMap((path) => path.slice(1).map((p, i) => [path[i], p]));
  let worst = 0;
  for (const f of bus) for (const c of f.geometry.coordinates) {
    const p = toPx(c, near.zoom).map((v, i) => v - origin3[i]);
    worst = Math.max(worst, Math.min(...arms.map(([a, b]) => nearest([a, b], p).d)));
  }
  assert.ok(worst < 6, `drawn line strays ${worst.toFixed(2)} px off its streets (the old rail-clearance bound let its sweep stray ~10 px)`);
});

test('rounding a tight turn moves no point farther than its bound from the street (#82)', () => {
  // The merge-distance rounding at sheet 3 averages over ±7 px twice: at a
  // tight interior turn that cuts the corner ~3.5 px inside it (~13 m at
  // zoom 14; Downing/29th measured 37.8 m off its street, #516 after10).
  // Bounded in the caller's pixels, the cut stays within the bound.
  const path = [[0, 0], [60, 0], [60, 60]];
  const plain = rounded(path, 7);
  const capped = rounded(path, 7, 1.5);
  const cut = (out) => Math.min(...resample(path, 1).map((p, i) => Math.hypot(out[i][0] - p[0], out[i][1] - p[1])));
  const worstPlain = Math.max(...resample(path, 1).map((p, i) => Math.hypot(plain[i][0] - p[0], plain[i][1] - p[1])));
  const worstCapped = Math.max(...resample(path, 1).map((p, i) => Math.hypot(capped[i][0] - p[0], capped[i][1] - p[1])));
  assert.ok(worstPlain > 3, `unbounded rounding cuts ${worstPlain.toFixed(2)} px off the corner`);
  assert.ok(worstCapped <= 1.501, `bounded rounding moves a point ${worstCapped.toFixed(2)} px off its street`);
  assert.ok(cut(capped) >= 0, 'bounded rounding keeps every point');
});

test('on sheet 3 a tight interior turn is drawn on its street, not cut inside it (#82)', () => {
  const street = (coords) => line({ mode: 'bus', cls: 'c15', routes: '1', n: 2, hw: 15, zoom: 'near' }, coords);
  const arms = [[[0, 0], [100, 0]], [[100, 0], [100, 100]]];
  const data = { routes: all([]), stations: all([]), terminals: null, streets: all([
    street([[0, 0], [100, 0], [100, 100]].map(([x, y]) => at3(x, y))),
  ]) };
  const bus = drawSheet(data, near).features.filter((f) => f.properties.kind === 'bus' && f.geometry.type === 'LineString');
  assert.ok(bus.length, 'the street is drawn');
  let worst = 0;
  for (const f of bus) for (const c of f.geometry.coordinates) {
    const p = toPx(c, near.zoom).map((v, i) => v - origin3[i]);
    worst = Math.max(worst, Math.min(...arms.map(([a, b]) => nearest([a, b], p).d)));
  }
  assert.ok(worst < 2.5, `drawn line strays ${worst.toFixed(2)} px off its street at the tight turn (the unbounded merge rounding cuts ~3.5 px here, and 37.8 m at Downing on the real map)`);
});

test("a turnaround's bow is drawn in one sweep: no bulge or pinch from the route data", () => {
  // A straight way back between two corners, and a bow out that bulges and pinches.
  const bow = [[0, 0], [-10, -20], [5, -45], [-5, -60], [20, -80], [60, -85], [100, 0]];
  const [out, back] = arced([st(bow), st([[0, 0], [100, 0]])]);
  assert.deepEqual(back.path, [[0, 0], [100, 0]], 'the straight way stays');
  assert.deepEqual([out.path[0], out.path.at(-1)], [[0, 0], [100, 0]], 'the bow keeps its corners');
  const turns = out.path.slice(2).map((p, i) => {
    const [a, b] = [out.path[i], out.path[i + 1]];
    const [u, v] = [[b[0] - a[0], b[1] - a[1]], [p[0] - b[0], p[1] - b[1]]];
    return Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
  });
  assert.ok(turns.every((t) => t >= -0.01) || turns.every((t) => t <= 0.01), 'it bends one way only');
  assert.ok(Math.abs(Math.min(...out.path.map((p) => p[1])) + 85) < 12, 'and reaches out about as far as it did');
});

test("where lines end together at a bar its name carries their letters, and a station's far bar is named too", () => {
  // A and B end side by side at Mill; C passes through Ford alone.
  const two = (y, route, color) => line({ mode: 'rail', route, color, slot: 0 }, [at(0, y), at(300, y)]);
  const lines = railLines(all([two(0, 'A', '#57C1E9'), two(0, 'B', '#4E9D2D')]), sheet);
  const marks = stationMarks(all([point({ id: 1, name: 'Mill', served: true, lines: 'A B', end: true }, at(300, 0)), point({ id: 2, name: 'Ford', served: true, lines: 'A B' }, at(150, 0))]), lines, sheet);
  const set = names(marks, lines, [], sheet);
  const mill = set.find((n) => n.mark.name === 'Mill');
  assert.deepEqual(mill.letters.map((l) => l.route).sort(), ['A', 'B']);
  assert.equal(set.find((n) => n.mark.name === 'Ford').letters.length, 0, 'lines running through need no letters at the name');
  // The letters sit in a row under the name, inside the room the name took.
  for (const l of mill.letters) assert.ok(l.at[0] >= mill.box[0] && l.at[0] <= mill.box[2] && l.at[1] <= mill.box[3] && l.at[1] > mill.box[1]);
  assert.ok(Math.abs(mill.letters[0].at[1] - mill.letters[1].at[1]) < 1e-6, 'one row');
  // A second bar far from the first is named as well, with the lines that end at it; a near one puts its letters on the first name.
  const ink = (route) => ({ route, color: '#57C1E9' });
  const far = { ...marks[0], bars: [{ ends: marks[0].ends, ending: [ink('A'), ink('B')] }, { ends: marks[0].ends.map((p) => [p[0] - 2 * SIZES.nameAgain, p[1]]), ending: [ink('E'), ink('W')] }] };
  const twice = names([far], lines, [], sheet).filter((n) => n.mark.name === 'Mill');
  assert.equal(twice.length, 2);
  assert.deepEqual(twice.map((n) => n.letters.map((l) => l.route).join('')), ['AB', 'EW']);
  const close = { ...far, bars: [far.bars[0], { ...far.bars[1], ends: marks[0].ends.map((p) => [p[0] - 20, p[1]]) }] };
  const once = names([close], lines, [], sheet);
  assert.equal(once.filter((n) => !n.railAlt.length).length, 1);
  assert.equal(once.find((n) => !n.railAlt.length).letters.map((l) => l.route).join(''), 'ABEW');
});

test('a station\'s platform-group marks are joined by the walk between them, from zoom 11', () => {
  const s4 = SHEETS.find((s) => s.id === 4);
  const origin4 = toPx([-105, 39.75], s4.zoom);
  const at4 = (x, y) => toLonLat([origin4[0] + x, origin4[1] + y], s4.zoom);
  const rail = (route, slot, y) => line({ mode: 'rail', route, color: '#57C1E9', slot }, [at4(0, y), at4(300, y)]);
  // Two pairs of lines, 60 px apart, with the station between them: two platform groups.
  const lines = railLines(all([rail('A', -0.5, 0), rail('B', 0.5, 0), rail('C', -0.5, 60), rail('E', 0.5, 60)]), s4);
  const marks = stationMarks(all([point({ id: 1, name: 'Mill', served: true, lines: 'A B C E', end: true }, at4(150, 30))]), lines, s4);
  assert.equal(marks.length, 1);
  assert.equal(marks[0].more.length, 1, 'two platform groups');
  assert.equal(marks[0].walks.length, 1, 'one walk between them');
  const middle = (bar) => [(bar[0][0] + bar[1][0]) / 2, (bar[0][1] + bar[1][1]) / 2];
  assert.deepEqual(marks[0].walks[0], [middle(marks[0].ends), middle(marks[0].more[0])], 'from mark to mark');
  // The walk comes with the capsules: the overview drawings keep the hub's ring and no walk.
  const s1 = SHEETS.find((s) => s.id === 1);
  const origin1 = toPx([-105, 39.75], s1.zoom);
  const at1 = (x, y) => toLonLat([origin1[0] + x, origin1[1] + y], s1.zoom);
  const wide = railLines(all([line({ mode: 'rail', route: 'A', color: '#57C1E9', slot: -0.5 }, [at1(0, 0), at1(300, 0)]),
    line({ mode: 'rail', route: 'B', color: '#57C1E9', slot: 0.5 }, [at1(0, 0), at1(300, 0)])]), s1);
  for (const m of stationMarks(all([point({ id: 1, name: 'Mill', served: true, lines: 'A B' }, at1(150, 0))]), wide, s1)) assert.deepEqual(m.walks, []);
});

test('a selected line gets its own nearby platform label', () => {
  const ink = (route) => ({ route, color: '#57C1E9' });
  const mark = { id: 1, name: 'Central', hub: true, end: true, lines: 'A B C', count: 3,
    ends: [[0, 0], [0, 10]], more: [[[70, 0], [70, 10]]],
    bars: [{ ends: [[0, 0], [0, 10]], ending: [ink('A'), ink('B')] },
      { ends: [[70, 0], [70, 10]], ending: [ink('C')] }] };
  const placed = names([mark], [], [], sheet);
  const usual = placed.find((n) => !n.railAlt.length);
  const picked = placed.find((n) => n.railAlt?.includes('C'));
  assert.ok(picked, 'a selected line at the other bar has a placement');
  assert.deepEqual(usual.railUnder, ['A', 'B', 'C']);
  assert.deepEqual(usual.letters.map((l) => l.route), ['A', 'B', 'C']);
  assert.deepEqual(picked.letters.map((l) => l.route), ['C']);
  assert.deepEqual(picked.at, [70, 5], 'the picked label is attached to its own bar');
  const gap = (box, p) => Math.hypot(Math.max(box[0] - p[0], 0, p[0] - box[2]), Math.max(box[1] - p[1], 0, p[1] - box[3]));
  assert.ok(gap(picked.box, [70, 5]) < gap(picked.box, [0, 5]), 'the label reads closer to its own bar');
  const first = placed.find((n) => n.railAlt?.includes('A'));
  assert.ok(first, 'the first bar also gets a selected placement');
  assert.ok(gap(first.box, [0, 5]) < gap(first.box, [70, 5]));
  // Either bar's pick keeps the other bar's letters up, so neither bar goes unlabelled.
  assert.deepEqual([...first.railOthers].sort(), ['C']);
  assert.deepEqual([...picked.railOthers].sort(), ['A', 'B']);
  // Without their name, letters under or beside a bar move up into its row — unless
  // that move would lay them over the name's own text, in which case they stay under
  // the text where the name was scored with them (#445).
  for (const n of [first, picked]) {
    const moved = n.bare[0].at[1] < n.letters[0].at[1];
    if (moved) assert.ok(n.bare[0].at[1] > n.box[1], 'the moved row sits in the name row, below its top');
    else assert.deepEqual(n.bare, n.letters, 'a row that would cover the text stays under it');
  }

  // Bus streets under it do not shorten a picked platform's name, as they do the ordinary one's.
  const streets = Array.from({ length: 81 }, (_, i) => ({ cls: 'c15', routes: '', path: [[-400, i * 5 - 200], [400, i * 5 - 200]] }));
  const busy = names([{ ...mark, name: 'Central Station' }], [], [], sheet, streets);
  assert.match(busy.find((n) => !n.railAlt.length).text, /Stn/);
  for (const n of busy.filter((x) => x.railAlt.length)) assert.match(n.text, /Station/);
});

test('a long hall says what it is down its length; a place that shares a station\'s name is not lettered twice; a label is never a list cut short', async () => {
  const data = { routes: all([]), stations: all([]), streets: all([]), stops: null };
  const room = (w, more) => ({ type: 'Feature', properties: { id: 1, name: 'Hall', ...more }, geometry: { type: 'Polygon', coordinates: [[at3(0, 0), at3(w, 0), at3(w, 20), at3(0, 20), at3(0, 0)]] } });
  const label = (w, more) => drawSheet({ ...data, terminals: all([room(w, more)]) }, near).features.find((f) => f.properties.kind === 'hall-name');
  assert.equal(label(400, { underground: 1 }).properties.text, 'Bus concourse');
  assert.equal(label(400).properties.text, 'Bus station');
  assert.equal(label(60), undefined, 'too short for the words');
  const [a, b] = label(400).geometry.coordinates;
  assert.ok(a[0] < b[0] && Math.abs(a[1] - b[1]) < 1e-9, 'along its length, reading left to right');
  const { sheetStyle } = await import('../public/js/sheets/style.js');
  const style = sheetStyle('dark', ['Union Station']);
  assert.ok(JSON.stringify(style.layers.find((l) => l.id === 'place-4').filter).includes('UNION STATION'));
  const ids = style.layers.map((l) => l.id);
  assert.ok(ids.indexOf('hall-name-4') > ids.indexOf('street-name-4'), 'placed before street names, which give way');
});

test('a station elsewhere does not hide a baked place of the same name (#1147)', async () => {
  const { sheetStyle } = await import('../public/js/sheets/style.js');
  const { filterOf } = await import('../qa/drawn/expressions.mjs');
  const layers = sheetStyle('dark', ['Union Station', 'Sheridan'], []).layers;
  const planned = filterOf(layers.find((l) => l.id === 'place-4-planned'));
  const fallback = filterOf(layers.find((l) => l.id === 'place-4'));
  const feature = (p) => ({ class: 'neighbourhood', ...p });
  assert.equal(planned(14, feature({ name: 'SHERIDAN', side: 'center' })), true, 'the baked place stands; its station is 10 km away');
  assert.equal(planned(14, feature({ name: 'SHERIDAN', side: 'center', place_station: true })), false, 'a station at the place says it instead');
  assert.equal(planned(14, feature({ name: 'UNION STATION', side: 'center' })), true, 'a baked place is judged by the station baked at it, not by its name');
  assert.equal(fallback(14, feature({ name: 'UNION STATION' })), false, 'an unbaked tile keeps the name-only rule');
});

test('lines that end over a hall end at its wall; a corner beside a wall sits on it; a street carrying all of a neighbour\'s routes is no lighter', async () => {
  const { onWalls, gathered } = await import('../scripts/lib/sheets.mjs');
  // A hall 200 wide and 40 deep; A and B come down from the north and stop in the middle of it.
  const room = { type: 'Feature', properties: { id: 1, name: 'Hall' }, geometry: { type: 'Polygon', coordinates: [[at3(0, 0), at3(200, 0), at3(200, 40), at3(0, 40), at3(0, 0)]] } };
  const walls = halls(all([room]), near);
  const down = (route, color) => line({ mode: 'rail', route, color, slot: 0 }, [at3(100, -400), at3(100, 20)]);
  const stations = all([point({ id: 1, name: 'Mill', served: true, lines: 'A B', end: true }, at3(100, 20))]);
  const y = (walled) => {
    const lines = railLines(all([down('A', '#57C1E9'), down('B', '#4E9D2D')]), near);
    const [m] = stationMarks(stations, lines, near, walled);
    return [m.ends[0][1] - origin3[1], Math.max(...lines.flatMap((l) => l.paths.flat().map((p) => p[1]))) - origin3[1]];
  };
  assert.ok(y([])[0] > 10, 'with no hall the bar is where the track stops');
  const [bar, tip] = y(walls);
  assert.ok(Math.abs(bar) < 1 && tip < 1, 'with one, the bar is on the north wall and no line runs past it');
  // A corner 6 px off the wall moves onto it, with no hook left behind; a far one stays.
  const ring = [[0, 0], [200, 0], [200, 40], [0, 40], [0, 0]];
  const [a, b] = onWalls([st([[50, 46], [51, 50], [50, 120]]), st([[50, 46], [120, 100]]), st([[300, 300], [320, 300]])], [{ ring }], SIZES.hallReach);
  assert.deepEqual(a.path, [[50, 40], [50, 120]]);
  assert.deepEqual(b.path[0], [50, 40]);
  // Two streets gather into one that the data drew lighter: it takes the heavier's weight. One that drops a route keeps its own.
  const g = gathered([st([[0, 0], [100, 0]], { routes: '1 2', cls: 'c10', hw: 10 }), st([[100, 0], [200, 0]], { routes: '1 2 3', cls: 'c30', hw: 30 }), st([[200, 0], [300, 0]], { routes: '3', cls: 'c60', hw: 60 })]);
  assert.deepEqual(g.map((s) => s.cls), ['c10', 'c10', 'c60']);
});

test('a stop whose ring would sit half under a rail line is not ringed', () => {
  const s = SHEETS.find((s) => s.id === 4);
  const o = toPx([-105, 39.75], s.zoom);
  const ll = (x, y) => toLonLat([o[0] + x, o[1] + y], s.zoom);
  const data = { routes: all([line({ mode: 'rail', route: 'A', color: '#57C1E9', slot: 0 }, [ll(0, 0), ll(400, 0)])]), stations: all([]), streets: all([]), terminals: null,
    stops: all([point({ id: 'under', routes: '15' }, ll(200, 3)), point({ id: 'clear', routes: '15' }, ll(200, 30))]) };
  assert.deepEqual(drawSheet(data, s).features.filter((f) => f.properties.kind === 'stop').map((f) => f.properties.id), ['clear']);
});

test('a street with many routes is named along it in complete pieces, never a count of the rest', () => {
  const street = (routes, coords) => line({ mode: 'bus', cls: 'c15', routes, n: routes.split(' ').length, hw: 15, zoom: 'near' }, coords);
  const many = '0 3L 9 10 52 83 120X FF';
  const draw = (len) => drawSheet({ routes: all([]), stations: all([]), terminals: null, streets: all([street(many, [at3(0, 0), at3(len, 0)])]) }, near).features;
  const pieces = (len) => draw(len).filter((f) => f.properties.kind === 'bus-label').map((f) => String(f.properties.label).split(', '));
  // A piece names its own routes in full (no ellipsis, no "+N" in the text), at most six of them.
  const whole = many.split(' ');
  for (const ps of [pieces(600), pieces(60)]) for (const rs of ps) {
    assert.ok(rs.length > 0 && rs.length <= 6, `${rs.join(', ')} is one to six numbers`);
    assert.ok(rs.every((r) => whole.includes(r) && r), `${rs.join(', ')} names only this street's routes, in full`);
  }
  // A long street names every route it carries, once or more, across its pieces.
  const named = new Set(pieces(600).flat());
  assert.deepEqual([...named].sort(), [...whole].sort());
  assert.ok(pieces(600).length > 1, 'a street of eight routes takes more than one piece');
  assert.equal(draw(60).find((f) => f.properties.kind === 'bus').properties.routes, '0, 3L, 9, 10, 52, 83, 120X, FF', 'a tap still gives the whole list');
});

test("a stop's ring sits on the street its buses are drawn on, and the two sides of a street are one ring", () => {
  const s4 = SHEETS.find((s) => s.id === 4);
  const o = toPx([-105, 39.75], s4.zoom);
  const ll = (x, y) => toLonLat([o[0] + x, o[1] + y], s4.zoom);
  const stop = (id, routes, x, y, heading) => point({ id, name: `Stop ${id}`, lines: routes, heading }, ll(x, y));
  const streets = [{ routes: '15 19', cls: 'c15', path: [[o[0], o[1]], [o[0] + 400, o[1]]] }, { routes: '7', cls: 'c30', path: [[o[0], o[1] + 12], [o[0] + 400, o[1] + 12]] }];
  const rings = stopRings([stop('a', '15', 100, -9, 'Eastbound'), stop('b', '19', 102, 8, 'Westbound'), stop('c', '15', 300, 9, 'Eastbound'), stop('d', '99', 200, 5)], streets, s4);
  const rel = (r) => [Math.round(r.at[0] - o[0]), Math.round(r.at[1] - o[1])];
  assert.deepEqual(rings.map((r) => r.id), ['a', 'c', 'd']);
  assert.deepEqual(rel(rings[0]), [100, 0], 'on its own street, not the nearer one of another route');
  assert.deepEqual(rings[0].routes, ['15', '19']);
  assert.equal(rings[0].heading, '', 'two ways, so no one heading');
  assert.deepEqual(rel(rings[1]), [300, 0]);
  assert.deepEqual(rel(rings[2]), [200, 5], 'a stop with no street of its own drawn near stays where it is');
});

test("a station's two gates one way round that land ring on ring are rings in a row, each its own (#102)", () => {
  const s4 = SHEETS.find((s) => s.id === 4);
  const o = toPx([-105, 39.75], s4.zoom);
  const ll = (x, y) => toLonLat([o[0] + x, o[1] + y], s4.zoom);
  const stop = (id, name, routes, x, y, heading) => point({ id, name, lines: routes, heading }, ll(x, y));
  // The line ends level with Gate A; Gate B is past its end, so both would land at the end.
  const streets = [{ routes: '120 120L', cls: 'c30', path: [[o[0], o[1]], [o[0] + 100, o[1]]] }];
  const rings = stopRings([stop('a', 'Eastlake & 124th Station Gate A', '120', 100, 6, 'Northbound'), stop('b', 'Eastlake & 124th Station Gate B', '120L', 106, 10, 'Northbound')], streets, s4);
  assert.deepEqual(rings.map((r) => r.routes), [['120'], ['120L']], 'each gate keeps its own routes');
  assert.ok(Math.hypot(rings[0].at[0] - rings[1].at[0], rings[0].at[1] - rings[1].at[1]) >= 2 * SIZES.stopRing + 1.5, 'clear of each other');
  assert.ok(rings.every((r) => Math.abs(r.at[1] - o[1]) < 0.01), 'both on the line');
  // A second call at one stop ("{2nd Pass}") is the same stop: one ring.
  const again = stopRings([stop('c', '21st Ave & Terry St', '120', 50, 4, 'Northbound'), stop('d', '21st Ave & Terry St  {2nd Pass}', '120', 51, 4, 'Northbound')], streets, s4);
  assert.equal(again.length, 1);
});

test('a stop in a bay or set back from the road still lands on its line, up to SIZES.stopReach metres off (#168)', () => {
  const s4 = SHEETS.find((s) => s.id === 4);
  const o = toPx([-105, 39.75], s4.zoom);
  const ll = (x, y) => toLonLat([o[0] + x, o[1] + y], s4.zoom);
  const m = 512 * 2 ** s4.zoom / (40075016.7 * Math.cos((39.75 * Math.PI) / 180)); // one metre in px
  const stop = (id, y) => point({ id, name: `Stop ${id}`, lines: '65' }, ll(100 * Number(id), y));
  const streets = [{ routes: '65', cls: 'c30', path: [[o[0], o[1]], [o[0] + 800, o[1]]] }];
  const rings = stopRings([stop('1', 70 * m), stop('2', (SIZES.stopReach - 5) * m), stop('3', (SIZES.stopReach + 20) * m)], streets, s4);
  const rel = (r) => Math.round(r.at[1] - o[1]);
  assert.deepEqual(rings.map(rel), [0, 0, Math.round((SIZES.stopReach + 20) * m)], 'a bay stop 70 m off and one just inside the reach land on the line; one past it stays');
});

test('a stop each way either side of a crossing is one ring at the crossing (Chris, 2026-11-20)', () => {
  const s4 = SHEETS.find((s) => s.id === 4);
  const o = toPx([-105, 39.75], s4.zoom);
  const ll = (x, y) => toLonLat([o[0] + x, o[1] + y], s4.zoom);
  const m = SIZES.stopPair * 512 * 2 ** s4.zoom / (40075016.7 * Math.cos((39.75 * Math.PI) / 180)); // stopPair metres in px
  const stop = (id, name, routes, x, heading) => point({ id, name, lines: routes, heading }, ll(x, 0));
  const streets = [{ routes: 'FreeRide 8', cls: 'c15', path: [[o[0] - 400, o[1]], [o[0] + 400, o[1]]] }];
  const rings = stopRings([
    stop('a', '16th Street & Stout St', 'FreeRide', -0.4 * m, 'Northwest-bound'), stop('b', '16th Street & Stout St', 'FreeRide', 0.4 * m, 'Southeast-bound'),
    stop('c', '16th Street & Champa St', 'FreeRide', 300, 'Northwest-bound'), stop('d', '16th Street & Champa St', 'FreeRide', 300 + 1.2 * m, 'Southeast-bound'),
    stop('e', '16th Street & Curtis St', 'FreeRide', -300, 'Northwest-bound'), stop('f', '16th Street & Curtis St', '8', -300 + 0.5 * m, 'Southeast-bound'),
    stop('g', 'Monaco Pkwy & Mansfield Ave', '8', 200, 'Northbound'), stop('h', 'Monaco Pkwy & Mansfield Ave', '8', 200 + 0.4 * m, 'Southbound'),
  ], streets, s4, undefined, new Set(['FreeRide']));
  const rel = (r) => Math.round(r.at[0] - o[0]);
  assert.deepEqual(rings.map((r) => r.id), ['a', 'c', 'd', 'e', 'f', 'g', 'h'], 'the pair at Stout is one; farther apart, other routes, or not free, stay two');
  assert.equal(rel(rings[0]), 0, 'between the two: at the crossing');
  assert.equal(rings[0].heading, '', 'both ways');
  const named = (route, name) => ({ type: 'Feature', properties: { route, name, mode: 'bus' }, geometry: null });
  assert.deepEqual([...freeRoutes({ features: [named('FreeRide', '16th Street FreeRide'), named('MetroRide', 'Free MetroRide'), named('0', 'Broadway'), named('FF', 'Flatiron Flyer')] })], ['FreeRide', 'MetroRide'], 'free by RTD\'s own name');
});

test('a loop round blocks keeps its own path: a sweep is drawn only where it stays within a street of it', () => {
  // Out along y = 0, round a block 300 wide and 150 deep, back along y = -150 to a corner above the start.
  const loop = [[0, 0], [-300, 0], [-300, -150], [0, -150]];
  const [kept] = arced([st(loop), st([[0, 0], [0, -150]])], () => Infinity, 0, 6);
  assert.deepEqual(kept.path, loop, 'the loop is drawn where the route runs');
  const bow = [[0, 0], [-10, -20], [5, -45], [-5, -60], [20, -80], [60, -85], [100, 0]];
  const [smooth] = arced([st(bow), st([[0, 0], [100, 0]])], () => Infinity, 0, 30);
  assert.notDeepEqual(smooth.path, bow, 'a wandering bow is still drawn in one sweep');
});

test('a turnaround whose own path runs against rail is drawn as a sweep beside it within the bound, and keeps its path where rail is far', () => {
  // A loop out west of the corners (0,0) and (0,100), its far side 8 px from rail down x = -108:
  // too far from a sweep to be smoothed (along 3), but the rail drawn wider than its track covers it.
  // The beside-rail sweep may stray at most `along` from where the street runs: with along 3 no
  // sweep within 3 px stands clear, so the loop keeps its own path (#516); with along 20 the sweep
  // beside rail is drawn, within 20 px of where it runs.
  const bow = [[0, 0], [-60, -5], [-95, 20], [-100, 50], [-95, 80], [-60, 105], [0, 100]];
  const pair = () => [st(bow), st([[0, 0], [0, 100]])];
  const rail = (p) => Math.abs(p[0] + 108);
  const [free] = arced(pair(), () => Infinity, 20, 3);
  assert.deepEqual(free.path, bow, 'with no rail near, the loop keeps its own path');
  const [kept] = arced(pair(), rail, 20, 3);
  assert.deepEqual(kept.path, bow, 'within 3 px of where it runs nothing stands clear: the loop keeps its path');
  const [held] = arced(pair(), rail, 20, 20);
  const clearOf = Math.min(...held.path.map(rail));
  const off = Math.max(...held.path.map((p) => nearest(bow, p).d));
  assert.ok(clearOf >= 20, `stands ${clearOf.toFixed(1)} px from rail`);
  assert.ok(off <= 20, `drawn within ${off.toFixed(1)} px of where it runs`);
  assert.deepEqual([held.path[0], held.path.at(-1)], [bow[0], bow.at(-1)], 'its corners stay put');
});

test("a turnaround's bow is drawn tighter where it would run against rail, and a line's lead-in starts from its station, not its tail track's end", () => {
  // A bow from (0,0) round to (0,100) that reaches 120 out; rail runs down x = 125.
  const loop = [st([[0, 0], [60, -10], [120, 50], [60, 110], [0, 100]]), st([[0, 0], [0, 100]])];
  const reach = (list) => Math.max(...list[0].path.map((p) => p[0]));
  const free = reach(arced(loop));
  const held = reach(arced(loop, (p) => Math.abs(125 - p[0]), 30));
  assert.ok(free > 100 && held <= 96 && held > 50, `drawn in from ${free} to ${held}`);
  // The track runs 60 px past the last station. The line bends over a long lead-in, not in the last few pixels.
  const s4 = SHEETS.find((s) => s.id === 4);
  const o = toPx([-105, 39.75], s4.zoom);
  const ll = (x, y) => toLonLat([o[0] + x, o[1] + y], s4.zoom);
  const track = (route, color) => line({ mode: 'rail', route, color, slot: 0 }, [ll(-900, 0), ll(520, 0), ll(580, 0)]);
  const lines = railLines(all([track('A', '#57C1E9'), track('B', '#4E9D2D')]), s4);
  stationMarks(all([point({ id: 1, name: 'First', served: true, lines: 'A B' }, ll(-880, 0)), point({ id: 2, name: 'Last', served: true, lines: 'A B', end: true }, ll(520, 0))]), lines, s4);
  for (const l of lines) {
    const end = l.paths[0].at(-1);
    assert.ok(Math.abs(end[0] - o[0] - 520) < 2, 'ends at the bar');
    // The curve into the bar is as long as at any line's end (fourteen pitches), not squeezed into what the tail left of it.
    const pitch = SIZES.rail[4] + SIZES.gap[4];
    assert.ok(end[0] - l.paths[0].at(-17)[0] > 13 * pitch, 'a long, gentle lead-in');
  }
});

test('a heavy street does not run on past the corner its routes turn at', () => {
  const street = (cls, routes, hw, coords) => line({ mode: 'bus', cls, routes, n: 1, hw, zoom: 'far' }, coords);
  // The trunk comes in from the west and turns south; an hourly street carries straight on for 20 px.
  const drawn = busStreets(all([
    street('c5', '1 2 3', 5, [at(0, 0), at(200, 0)]),
    street('c5', '1 2 3', 5, [at(200, 0), at(200, 150)]),
    street('c60', '8', 60, [at(200, 0), at(220, 0)]),
    street('c60', '8 9', 60, [at(220, 0), at(220, -150)]),
  ]), sheet);
  assert.equal(drawn.find((s) => s.routes === '8').cls, 'c60', 'the short hourly street keeps its own weight');
  assert.ok(drawn.filter((s) => s.routes === '1 2 3').every((s) => s.cls === 'c5'));
});

test('a short stretch is made heavier only by a stretch of the same routes', () => {
  const corner = (x) => [[[x, 0], [x, -80]], [[x, 0], [x, 80]]].map((p) => st(p, { cls: 'c10', routes: '5' }));
  // Other routes: the 12 px hourly stretch after the heavy one is not drawn as heavy.
  const stub = evened([st([[0, 0], [100, 0]], { cls: 'c5', routes: '1 2 3' }), st([[100, 0], [112, 0]], { cls: 'c60', routes: '8' }), ...corner(112)], 32);
  assert.equal(stub.find((s) => s.routes === '8').cls, 'c60');
  // The same routes: a short stretch weighed a class apart is the measure's noise, either way.
  const same = evened([st([[0, 100], [100, 100]], { cls: 'c15', routes: '8' }), st([[100, 100], [112, 100]], { cls: 'c60', routes: '8' }), ...corner(112).map((s) => ({ ...s, path: s.path.map(([x, y]) => [x, y + 100]) }))], 32);
  assert.ok(same.filter((s) => s.routes === '8').every((s) => s.cls === 'c15'));
});

test('a short run off a corridor into streets drawn far fainter takes their weight, not a stub ending in nothing', async () => {
  const { unstubbed } = await import('../scripts/lib/sheets.mjs');
  const [one, two] = [SHEETS.find((s) => s.id === 1), SHEETS.find((s) => s.id === 2)];
  // A corridor turns at a corner; a 7 px piece leaves it east to a fork of hourly streets.
  const place = (stub) => [
    st([[-100, 0], [0, 0]], { routes: 'FF LD1', cls: 'c15', hw: 15 }),
    st([[0, 0], [0, 100]], { routes: 'FF LD1 120X', cls: 'c15', hw: 15 }),
    st([[0, 0], [stub, 0]], { routes: 'FF LD1 120X', cls: 'c15', hw: 15 }),
    st([[stub, 0], [stub + 100, 0]], { routes: 'FF', cls: 'c60', hw: 60 }),
    st([[stub, 0], [stub, -100]], { routes: '120X', cls: 'c60', hw: 60 }),
  ];
  const stubOf = (out, stub) => out.find((s) => s.path[0][0] === 0 && s.path.at(-1)[0] === stub && s.path.at(-1)[1] === 0);
  // On the opening sheet the hourly streets are hairlines: the piece takes their weight and headway.
  const fixed = stubOf(unstubbed(place(7), one, SIZES.busTick), 7);
  assert.equal(fixed.cls, 'c60');
  assert.equal(fixed.hw, 60);
  // The corridor it left keeps its weight.
  assert.ok(unstubbed(place(7), one, SIZES.busTick).filter((s) => s.path[0][0] === -100 || s.path.at(-1)[1] === 100).every((s) => s.cls === 'c15'));
  // On the next sheet the quiet step reads as a street: the corner is a fork and stays as it is.
  assert.equal(stubOf(unstubbed(place(7), two, SIZES.busTick), 7).cls, 'c15');
  // A run as long as a tick is a street of its own.
  assert.equal(stubOf(unstubbed(place(SIZES.busTick + 6), one, SIZES.busTick), SIZES.busTick + 6).cls, 'c15');
  // A run of two short pieces through a bend is measured whole.
  const bent = unstubbed([...place(7).filter((s) => s.path[0][0] !== 0 || s.path.at(-1)[1] !== 0), st([[0, 0], [4, 0]], { routes: 'FF', cls: 'c15' }), st([[4, 0], [7, 0]], { routes: 'FF', cls: 'c15' })], one, SIZES.busTick);
  assert.ok(bent.filter((s) => s.path[0][1] === 0 && s.path.at(-1)[1] === 0 && s.path.at(-1)[0] <= 7 && s.path[0][0] >= 0).every((s) => s.cls === 'c60'));
});

test('a weight gathered at a corner is not handed on down a route, and not taken from buses with another street to take', async () => {
  const { gathered } = await import('../scripts/lib/sheets.mjs');
  // One short heavy piece of a route does not make the rest of that route heavy.
  const route = gathered([st([[0, 0], [20, 0]], { routes: '28', cls: 'c15' }), st([[20, 0], [200, 0]], { routes: '28', cls: 'c60' }), st([[200, 0], [400, 0]], { routes: '28', cls: 'c60' })]);
  assert.deepEqual(route.map((s) => s.cls), ['c15', 'c60', 'c60']);
  // Each street is judged by the weight it came in with: the third takes the second's own, not the first's.
  const chain = gathered([st([[0, 50], [100, 50]], { routes: '1', cls: 'c5' }), st([[100, 50], [200, 50]], { routes: '1 2', cls: 'c30' }), st([[200, 50], [300, 50]], { routes: '1 2 3', cls: 'c60' })]);
  assert.deepEqual(chain.map((s) => s.cls), ['c5', 'c5', 'c30']);
  // Routes 1 and 2 meet a street with both and one more, but route 2 can also turn off: the wider street keeps its weight.
  const split = gathered([st([[0, 100], [100, 100]], { routes: '1 2', cls: 'c10' }), st([[100, 100], [200, 100]], { routes: '1 2 3', cls: 'c30' }), st([[100, 100], [100, 200]], { routes: '2 9', cls: 'c60' })]);
  assert.equal(split.find((s) => s.routes === '1 2 3').cls, 'c30');
});

test('a route number is not set on a tight bend, and one on a hall is not the hall\'s label (#597)', () => {
  const empty = { routes: all([]), stations: all([]), stops: null };
  const labels = (data) => drawSheet(data, near).features.filter((f) => f.properties.kind === 'bus-label');
  // A street that turns a right angle at the middle, where its one number would be set: no label.
  const corner = line({ mode: 'bus', cls: 'c15', routes: '72', n: 1, hw: 15, zoom: 'near' }, [at3(0, 0), at3(0, 80), at3(80, 80)]);
  assert.equal(labels({ ...empty, streets: all([corner]), terminals: null }).length, 0, 'the only number on the street is not wrapped round its corner');
  // A straight street beside a hall, with the room's floor above it where its number would sit.
  const room = hall(1, [at3(50, -36), at3(150, -36), at3(150, -4), at3(50, -4)]);
  const beside = line({ mode: 'bus', cls: 'c15', routes: '1', n: 1, hw: 15, zoom: 'near' }, [at3(0, 0), at3(200, 0)]);
  assert.equal(labels({ ...empty, streets: all([beside]), terminals: all([room]) }).length, 0, 'the number stays off the hall');
  // On open ground the same street still names its route.
  assert.equal(labels({ ...empty, streets: all([beside]), terminals: null }).length, 1);
});

test('a route list is not laid across another street\'s line (#952)', () => {
  const empty = { routes: all([]), stations: all([]), stops: null };
  // Only the run's own list: the crossing street names route 9 of its own.
  const lists = (data) => drawSheet(data, near).features.filter((f) => (f.properties.kind === 'bus-label' || f.properties.kind === 'bus-stack')
    && String(f.properties.label ?? '').split(/[ ,]+/).includes('1'));
  const run = line({ mode: 'bus', cls: 'c15', routes: '1 2 3', n: 3, hw: 15, zoom: 'near' }, [at3(0, 0), at3(200, 0)]);
  assert.equal(lists({ ...empty, streets: all([run]), terminals: null }).length, 1, 'the list is set on open ground');
  // A street crossing right where the figures would sit, on either side of the run.
  const crossing = line({ mode: 'bus', cls: 'c60', routes: '9', n: 1, hw: 60, zoom: 'near' }, [at3(100, -40), at3(100, 40)]);
  assert.equal(lists({ ...empty, streets: all([run, crossing]), terminals: null }).length, 0, 'no list is set across it');
  // The same crossing well outside the band the figures take does not stop the list.
  const beyond = line({ mode: 'bus', cls: 'c60', routes: '9', n: 1, hw: 60, zoom: 'near' }, [at3(100, 40), at3(100, 80)]);
  assert.equal(lists({ ...empty, streets: all([run, beyond]), terminals: null }).length, 1);
});

test('a list too long for one row is stacked in two beside a straight street, turned the way the street runs', async () => {
  const { stacked } = await import('../scripts/lib/sheets.mjs');
  const { sheetStyle } = await import('../public/js/sheets/style.js');
  assert.deepEqual(stacked('1 2 3 4 15L 83'), ['1, 2, 3,', '4, 15L, 83']);
  assert.deepEqual(stacked('7'), ['7']);
  const one = { routes: '1 2 3 4 5 6', cls: 'c15', n: 6, path: [[0, 0], [70, 0]] };
  const width = (s, rows = 1) => (rows > 1 ? 60 : 110);
  const [run] = labelRuns([one], 200, width);
  assert.equal(run.rows, 2, 'one row needs 110 and the street is 70 long: two rows');
  assert.equal(labelRuns([{ ...one, path: [[0, 0], [50, 0]] }], 200, width).length, 0, 'too short for two rows as well: no label');
  assert.equal(labelRuns([{ ...one, path: [[0, 0], [150, 0]] }], 200, width)[0].rows, 1, 'one row where it fits');
  // On a bend the rows would leave the street: no stacked label there.
  assert.equal(labelRuns([{ ...one, path: [[0, 0], [35, 12], [70, 0]] }], 200, width).length, 0);
  for (const theme of ['light', 'dark']) {
    const layer = sheetStyle(theme).layers.find((l) => l.id === 'bus-stack-2');
    assert.equal(layer.layout['symbol-placement'] ?? 'point', 'point');
    assert.deepEqual(layer.layout['text-rotate'], ['get', 'angle']);
    assert.equal(layer.layout['text-rotation-alignment'], 'map');
  }
});

test('a homeless list is set on its own page layer, allowed over padding alone (#321)', async () => {
  const { sheetStyle } = await import('../public/js/sheets/style.js');
  for (const theme of ['light', 'dark']) {
    const layers = sheetStyle(theme).layers;
    const homeless = layers.find((l) => l.id === 'bus-number-homeless-2');
    assert.ok(homeless, 'the tagged layer exists');
    assert.equal(homeless.layout['text-allow-overlap'], true);
    assert.ok(JSON.stringify(homeless.filter).includes('homeless'));
    const plain = layers.find((l) => l.id === 'bus-number-2');
    assert.ok(JSON.stringify(plain.filter).includes('homeless'), 'the plain layer leaves tagged lists to their own');
    assert.equal(plain.layout['text-allow-overlap'], true, 'a build-placed list is never silently dropped by placement');
  }
});

test('every build-placed one-row list always draws; stacks keep the sheet-4 rule (#952, #582/#583)', async () => {
  const { sheetStyle } = await import('../public/js/sheets/style.js');
  // #952 verification (Mac jobs 2491/2492): at z15 the page dropped the planned
  // one-row list `1, 6, 10, 23, 43`, leaving routes 6, 10 and 43 with no number in
  // the hub view. The plan audits every pair (check:plan: no overlaps), so the page
  // must draw its one-row placements. Two-row stacks stay collision-managed except
  // on sheet 4: forcing them everywhere drew them over station letters at z15.
  const dropping = [];
  for (const theme of ['light', 'dark']) {
    const layers = sheetStyle(theme).layers;
    for (const layer of layers.filter((l) => /^(bus-number|picked-number)-/.test(l.id))) {
      if (layer.layout['text-allow-overlap'] !== true) dropping.push(`${theme} ${layer.id}`);
    }
    for (const layer of layers.filter((l) => /^(bus-stack|picked-stack)-/.test(l.id) && !/-homeless-|-4$/.test(l.id))) {
      if (layer.layout['text-allow-overlap'] === true) dropping.push(`${theme} ${layer.id} (stack forced)`);
    }
    // Tiles are cut one zoom under the drawing, so spacing baked at the tile
    // zoom doubles on screen at z16: 160 tile px lands the design 320 px.
    assert.equal(layers.find((l) => l.id === 'bus-number-4').layout['symbol-spacing'], 160);
    assert.equal(layers.find((l) => l.id === 'bus-number-3').layout['symbol-spacing'], 260);
  }
  assert.deepEqual(dropping, [], 'no one-row list may silently drop, and no shallow stack may be forced');
});

test('a line does not end at a station while another of its stations lies beyond, however near the end of the track', () => {
  // The widest sheet: the last two stations are 12 px apart, nearer than three pitches.
  const s1 = SHEETS.find((s) => s.opens);
  const o1 = toPx([-105, 39.75], s1.zoom);
  const at1 = (x, y) => toLonLat([o1[0] + x, o1[1] + y], s1.zoom);
  const two = (route, color) => line({ mode: 'rail', route, color, slot: 0 }, [at1(-300, 0), at1(40, 0)]);
  const lines = railLines(all([two('E', '#552683'), two('R', '#C4D600')]), s1);
  const marks = stationMarks(all([
    point({ id: 1, name: 'City', served: true, lines: 'E R' }, at1(28, 0)),
    point({ id: 2, name: 'Gate', served: true, lines: 'E R', end: true }, at1(40, 0)),
  ]), lines, s1);
  const ending = (name) => marks.find((m) => m.name === name).bars.flatMap((b) => b.ending ?? []).map((e) => e.route).sort();
  assert.deepEqual(ending('City'), [], 'nothing ends at the station before the last');
  assert.deepEqual(ending('Gate'), ['E', 'R']);
});

test('the curve into a last station never reaches back past the station before: that bar stays on its line', () => {
  // The widest sheet. The track doglegs through City 30 px before it ends at Gate.
  const s1 = SHEETS.find((s) => s.opens);
  const o1 = toPx([-105, 39.75], s1.zoom);
  const at1 = (x, y) => toLonLat([o1[0] + x, o1[1] + y], s1.zoom);
  const rail = line({ mode: 'rail', route: 'E', color: '#552683', slot: 0 }, [at1(-300, 0), at1(0, 0), at1(10, 30), at1(40, 30)]);
  const lines = railLines(all([rail]), s1);
  const marks = stationMarks(all([
    point({ id: 1, name: 'City', served: true, lines: 'E' }, at1(10, 30)),
    point({ id: 2, name: 'Gate', served: true, lines: 'E', end: true }, at1(40, 30)),
  ]), lines, s1);
  const city = marks.find((m) => m.name === 'City');
  const mid = [(city.ends[0][0] + city.ends[1][0]) / 2, (city.ends[0][1] + city.ends[1][1]) / 2];
  assert.ok(nearest(lines[0].paths[0], mid).d < 1, `the line runs under the bar, not ${nearest(lines[0].paths[0], mid).d.toFixed(1)} px from it`);
});

test('a last station whose neighbour is closer than its name is tall is named beyond the end of the line', () => {
  const s1 = SHEETS.find((s) => s.opens);
  const o1 = toPx([-105, 39.75], s1.zoom);
  const at1 = (x, y) => toLonLat([o1[0] + x, o1[1] + y], s1.zoom);
  const named = (cityAt) => {
    const lines = railLines(all([line({ mode: 'rail', route: 'E', color: '#552683', slot: 0 }, [at1(0, -300), at1(0, 40)])]), s1);
    const marks = stationMarks(all([
      point({ id: 1, name: 'City', served: true, lines: 'E' }, at1(0, cityAt)),
      point({ id: 2, name: 'Gate/Park', served: true, lines: 'E', end: true }, at1(0, 40)),
    ]), lines, s1);
    return names(marks, lines, [], s1).find((n) => n.mark.name === 'Gate/Park');
  };
  // City 12 px before the end: a two-row name beside the bar would stand beside City too.
  assert.equal(named(28).anchor, 'top', 'the name hangs below the end of a line heading down the sheet');
  // With the station before far off, the name stands beside its bar as everywhere else.
  assert.equal(named(-150).anchor, 'left');
});

test('a bend smaller than a line is wide is drawn straight; a real turn keeps its place; the pack moves as one', () => {
  const s1 = SHEETS.find((s) => s.opens);
  const pitch = SIZES.rail[s1.id] + SIZES.gap[s1.id];
  const o1 = toPx([-105, 39.75], s1.zoom);
  const at1 = (x, y) => toLonLat([o1[0] + x, o1[1] + y], s1.zoom);
  const drawn = (track, slot = 0) => railLines(all([line({ mode: 'rail', route: 'E', color: '#552683', slot }, track.map(([x, y]) => at1(x, y)))]), s1)[0]
    .paths[0].map((p) => [p[0] - o1[0], p[1] - o1[1]]);
  const without = (track) => {
    const keep = SIZES.bend;
    SIZES.bend = 1e-9;
    try { return drawn(track); } finally { SIZES.bend = keep; }
  };
  // The track swings 6 px each way within 36 px of a long straight run.
  const wiggle = [[0, -300], [0, -30], [-6, -12], [6, 6], [0, 24], [0, 300]];
  const swing = (path) => Math.max(...path.map((p) => Math.abs(p[0])));
  assert.ok(swing(without(wiggle)) > 1.5, 'the wiggle shows when only rounded over three line widths');
  assert.ok(swing(drawn(wiggle)) < 0.75, `the line runs straight, not ${swing(drawn(wiggle)).toFixed(2)} px side to side`);
  const [first, second] = [drawn(wiggle), drawn(wiggle, 1)];
  for (const p of second) assert.ok(Math.abs(nearest(first, p).d - pitch) < 0.25, 'a line beside it stays one place over all the way');
  // A dogleg 30 px across is a real turn: the line still makes it where the track does.
  const dogleg = [[0, -300], [0, -15], [30, 15], [30, 300]];
  const [turn, was] = [drawn(dogleg), without(dogleg)];
  assert.ok(nearest(turn, [15, 0]).d < 1, 'it crosses half way where the track does');
  for (const p of turn) assert.ok(nearest(was, p).d <= SIZES.bend * pitch + 0.5, 'and is nowhere moved further than a bend may be');
  // A track that swings one way and ends the other arrives at its end the way it was heading.
  const hook = drawn([[0, -300], [0, -30], [-6, -12], [4, 0]]);
  assert.deepEqual(hook.at(-1).map((v) => Math.round(v)), [4, 0], 'the end stays where the track ends');
  assert.ok(Math.min(...hook.map((p) => p[0])) > -0.5, 'with no swing the other way first');
});

test('a name that cannot sit right beside its bar stands off only as far as it must', () => {
  const s1 = SHEETS.find((s) => s.opens);
  const o1 = toPx([-105, 39.75], s1.zoom);
  const at1 = (x, y) => toLonLat([o1[0] + x, o1[1] + y], s1.zoom);
  const lines = railLines(all([line({ mode: 'rail', route: 'E', color: '#552683', slot: 0 }, [at1(0, -300), at1(0, 300)])]), s1);
  const marks = stationMarks(all([point({ id: 1, name: 'City', served: true, lines: 'E' }, at1(0, 0))]), lines, s1);
  // A quiet street runs 7 px to each side of the line, where a name right beside the bar would sit.
  const streets = [-7, 7].map((x) => st([[o1[0] + x, o1[1] - 100], [o1[0] + x, o1[1] + 100]], { cls: 'c30', hw: 30 }));
  const off = (n) => Math.min(...marks[0].ends.map((p) => Math.hypot(Math.max(n.box[0] - p[0], 0, p[0] - n.box[2]), Math.max(n.box[1] - p[1], 0, p[1] - n.box[3]))));
  const [clear, beside] = [names(marks, lines, [], s1)[0], names(marks, lines, [], s1, streets)[0]];
  assert.ok(off(beside) > off(clear), 'the name moves off the street');
  assert.ok(off(beside) < 11, `but no further than it must: ${off(beside).toFixed(1)} px`);
});

test('a name set on a route\'s street has a second place off that route, for when it is picked (#117)', () => {
  // Chris: "The Union Station label sits on top of route 28".
  const s1 = SHEETS.find((s) => s.opens);
  const o1 = toPx([-105, 39.75], s1.zoom);
  const at1 = (x, y) => toLonLat([o1[0] + x, o1[1] + y], s1.zoom);
  const lines = railLines(all([line({ mode: 'rail', route: 'E', color: '#552683', slot: 0 }, [at1(0, -300), at1(0, 300)])]), s1);
  const marks = stationMarks(all([point({ id: 1, name: 'City', served: true, lines: 'E' }, at1(0, 0))]), lines, s1);
  // Quiet streets every 12 px across the line, one vertex at each end: the 28 on the one level with the bar.
  const streets = [-24, -12, 0, 12, 24].map((y) => ({ cls: 'c30', routes: y ? '1' : '28', n: 1, hw: 30, path: [[o1[0] - 200, o1[1] + y], [o1[0] + 200, o1[1] + y]] }));
  const [n] = names(marks, lines, [], s1, streets);
  const on = (box, y) => box[1] < o1[1] + y + 2 && box[3] > o1[1] + y - 2;
  assert.ok(on(n.box, 0), 'the name sits level with its bar, on the 28');
  const alt = n.alts.find((a) => a.routes.includes('28'));
  assert.ok(alt, 'it has a second place for the 28');
  assert.ok(!on(alt.box, 0), 'off the 28');
  assert.equal(alt.text, n.text);
  assert.deepEqual(n.left, []);
});

test('a district picked name clears real stop symbols even off its simplified route line', () => {
  const whole = SHEETS.find((s) => s.whole);
  const o = toPx([-105, 39.75], whole.zoom);
  const ll = (x, y) => toLonLat([o[0] + x, o[1] + y], whole.zoom);
  const lines = railLines(all([line({ mode: 'rail', route: 'E', color: '#552683', slot: 0 }, [ll(0, -300), ll(0, 300)])]), whole);
  const marks = stationMarks(all([point({ id: 1, name: 'Central', served: true, hub: true, lines: 'E' }, ll(0, 0))]), lines, whole);
  const [before] = names(marks, lines, [], whole);
  const position = [(before.box[0] + before.box[2]) / 2, (before.box[1] + before.box[3]) / 2];
  const stop = { at: [...position], routes: ['28'] };
  const [after] = names(marks, lines, [], whole, [], null, undefined, [stop]);
  assert.deepEqual(after.box, before.box, 'ordinary Network name stays in place');
  const alt = after.alts.find((a) => a.routes.includes('28'));
  assert.ok(alt, 'text finds another free place for the selected route');
  const [x, y] = stop.at;
  assert.ok(x < alt.box[0] - 4 || x > alt.box[2] + 4 || y < alt.box[1] - 4 || y > alt.box[3] + 4, 'the stop and name remain separate');
  assert.deepEqual(stop.at, position, 'the real stop never moves');
});

test('where a line at the side of a pack ends, the lines beside it carry straight on; where one in the middle ends, the others close up', () => {
  const s1 = SHEETS.find((s) => s.opens);
  const pitch = SIZES.rail[s1.id] + SIZES.gap[s1.id];
  const o1 = toPx([-105, 39.75], s1.zoom);
  const at1 = (x, y) => toLonLat([o1[0] + x, o1[1] + y], s1.zoom);
  // Three lines run down the sheet on one track. T ends 5 px past where the data moves the others over.
  const piece = (route, slot, from, to) => line({ mode: 'rail', route, color: '#552683', slot }, [at1(0, from), at1(0, to)]);
  const drawn = (pieces) => new Map(railLines(all(pieces), s1).map((l) => [l.route, l.paths[0].map((p) => p[0] - o1[0])]));
  // T at the side: the data centres E and R on the track from there on.
  const side = drawn([piece('T', -1, -300, 5), piece('E', 0, -300, 0), piece('E', -0.5, 0, 300), piece('R', 1, -300, 0), piece('R', 0.5, 0, 300)]);
  const spread = (xs) => Math.max(...xs) - Math.min(...xs);
  assert.ok(spread(side.get('E')) < 0.3, `E runs straight past the end of T, not ${spread(side.get('E')).toFixed(1)} px over`);
  assert.ok(spread(side.get('R')) < 0.3, 'and so does R');
  assert.ok(Math.abs(Math.abs(side.get('E')[0] - side.get('R')[0]) - pitch) < 0.3, 'one place apart');
  // T in the middle: C and E each move half a place in, and meet.
  const middle = drawn([piece('T', 0, -300, 5), piece('C', -1, -300, 0), piece('C', -0.5, 0, 300), piece('E', 1, -300, 0), piece('E', 0.5, 0, 300)]);
  for (const route of ['C', 'E']) assert.ok(Math.abs(spread(middle.get(route)) - pitch / 2) < 0.3, `${route} closes up half a place`);
});

test("a name level with another station's bar, and not with its own, reads as the other's", () => {
  const bar = (x, y) => [[x - 2.5, y], [x, y], [x + 2.5, y]];
  const [mine, before] = [bar(0, 0), bar(-11, -25)];
  // Up and to the right of its own bar, level with the bar of the station before: it is
  // nearer its own (15 px against 20), and still reads as the other's.
  assert.ok(strayed([12, -34, 98, -12], mine, [before]));
  // Beside its own bar it is its own, however near the other.
  assert.ok(!strayed([9, -11, 95, 11], mine, [before]));
  // Up on the diagonal with no bar level with it, it is still its own.
  assert.ok(!strayed([12, -34, 98, -12], mine, [bar(-30, -70)]));
  // Level with a bar far across the sheet is no confusion.
  assert.ok(!strayed([12, -34, 98, -12], mine, [bar(-80, -25)]));
  // And nearer another bar than its own it is the other's.
  assert.ok(strayed([12, -34, 98, -12], mine, [bar(14, -40)]));
});

test('nearer: a letter row nearer another bar than its own reads as the other\'s', () => {
  const bar = (x, y) => [[x - 2.5, y], [x, y], [x + 2.5, y]];
  // Letters hanging below a name beside its own bar: nearer their own, although level with a farther bar in y.
  assert.equal(nearer([12, 14, 98, 27], bar(0, 0), [bar(-11, -25)]), false);
  // The W-letter end of the row sitting right above another station's bar.
  assert.ok(nearer([-120, -34, -20, -21], bar(0, 0), [bar(-80, -20)]));
});

test('strayBy costs a name level with another station as much as sitting on it', () => {
  const bar = (x, y) => [[x - 2.5, y], [x, y], [x + 2.5, y]];
  const [mine, before] = [bar(0, 0), bar(-11, -25)];
  // Level with the other bar while not with its own: it reads as the other's, as bad as sitting on it.
  assert.ok(strayBy([12, -34, 98, -12], mine, [before]) > 14, 'level with the other costs the distance to its own');
  // Beside its own bar it is its own, however near the other: no cost.
  assert.equal(strayBy([9, -11, 95, 11], mine, [before]), 0);
  // Far above the diagonal with no bar level with it, it is still its own.
  assert.equal(strayBy([12, -34, 98, -12], mine, [bar(-30, -70)]), 0);
  // Nearer another bar than its own, the cost is the excess, never more than its own distance.
  const nearer = strayBy([12, -34, 98, -12], mine, [bar(14, -40)]);
  assert.ok(nearer > 0 && nearer < 15, `nearer costs its excess, got ${nearer}`);
});

test('a label run takes its street from the names of the stops its routes serve beside it', async () => {
  const { stopStreet, runStreet } = await import('../scripts/lib/sheets.mjs');
  assert.equal(stopStreet('S Broadway & W Florida Ave'), 'S Broadway');
  assert.equal(stopStreet('15th St & Welton St [ Z Stop ]'), '15th St');
  assert.equal(stopStreet('Federal Center Station Gate H'), null);
  const run = { path: [[0, 0], [300, 0]], routes: '15 15L' };
  const stop = (x, street, routes = ['15']) => ({ at: [x, 3], routes, street });
  assert.equal(runStreet(run, [stop(10, 'E Colfax Ave'), stop(100, 'Colfax Ave'), stop(200, 'Colfax Ave')], 8), 'Colfax Ave', 'a direction before the name is the same street');
  assert.equal(runStreet(run, [stop(10, 'Colfax Ave')], 8), null, 'one stop is not enough');
  assert.equal(runStreet(run, [stop(10, 'Colfax Ave'), stop(100, 'Colfax Ave'), stop(150, 'Broadway', ['0']), stop(200, 'Broadway', ['0'])], 8), 'Colfax Ave', "another route's stops don't vote");
  assert.equal(runStreet(run, [stop(10, 'Colfax Ave'), stop(100, 'Colfax Ave'), stop(150, 'Broadway'), stop(200, 'Broadway')], 8), null, 'no clear majority, no name');
  assert.equal(runStreet(run, [stop(10, 'Colfax Ave', ['15']), { at: [100, 40], routes: ['15'], street: 'Colfax Ave' }], 8), null, 'a stop off the run does not count');
  // RTD's stop names sometimes leave off the street's kind ("Colfax & Elati"): one sheet names it one way (#174).
  assert.equal(runStreet(run, [stop(10, 'Colfax'), stop(100, 'Colfax'), stop(200, 'Colfax Ave')], 8), 'Colfax Ave', 'the name with its kind, though fewer stops give it');
  const sheetStops = [stop(10, 'Colfax'), stop(100, 'Colfax'), { at: [900, 900], routes: ['15'], street: 'Colfax Ave' }];
  assert.equal(runStreet(run, sheetStops, 8), 'Colfax Ave', 'a run whose stops all leave it off takes the form the sheet\'s other stops give');
  assert.equal(runStreet(run, [stop(10, 'Broadway'), stop(100, 'Broadway')], 8), 'Broadway', 'a street with no kind keeps its name');
});

test('a bus line ends on a mark: led on to the stop its route ends at, lines ending at one stop share it; a spur near none of its stops goes', () => {
  const st = (path, routes) => ({ cls: 'c30', routes, path });
  const main = st([[0, 0], [400, 0]], 'FF');
  const ab = st([[100, 0], [100, 60]], 'AB');
  const ab2 = st([[100, 60], [106, 6]], 'AB');
  const twoTwoEight = st([[200, 0], [200, 50], [112, 8]], '228');
  const spur = st([[300, 0], [300, 20]], 'X');
  const stops = [{ at: [108, 4], routes: ['AB'] }, { at: [110, 5], routes: ['228'] }, { at: [0, 0], routes: ['FF'] }, { at: [400, 0], routes: ['FF'] }];
  const { streets, ends } = termini([main, ab, ab2, twoTwoEight, spur], stops, 1);
  assert.ok(!streets.includes(spur), 'the spur near none of its stops is not drawn');
  assert.equal(ends.filter((e) => e.at[0] > 50 && e.at[0] < 150).length, 1, 'AB and 228 end on one mark at their stop');
  const mark = ends.find((e) => e.at[0] > 50 && e.at[0] < 150);
  assert.deepEqual(mark.at, [108, 4], 'the mark is on the stop');
  assert.deepEqual(twoTwoEight.path.at(-1), [108, 4], '228 is led on to it');
  assert.ok(String(mark.routes).includes('228') && String(mark.routes).includes('AB'));
  assert.equal(ends.length, 3, 'each end of the line along the street is on its stop');
});

test('a line whose last stop is behind its end ends level with the stop, not doubled back to it (#102)', () => {
  const line = { cls: 'c30', routes: '120', path: [[0, 0], [100, 0]] };
  const { streets, ends } = termini([line], [{ at: [90, 8], routes: ['120'] }, { at: [0, 0], routes: ['120'] }], 1);
  assert.deepEqual(streets[0].path.at(-1).map(Math.round), [90, 0], 'the line stops level with its stop');
  assert.ok(streets[0].path.every((p) => p[0] <= 90.01), 'nothing runs on past it and back');
  assert.ok(ends.some((e) => Math.round(e.at[0]) === 90 && Math.round(e.at[1]) === 0), 'its mark is on the line, level with the stop');
  // Two gates, one behind the end and one beside the line short of it: ended level with the first, it isn't led on to the second.
  const two = { cls: 'c30', routes: '120 120L', path: [[0, 0], [100, 0]] };
  const done = termini([two], [{ at: [92, 6], routes: ['120L'] }, { at: [91, -9], routes: ['120'] }, { at: [0, 0], routes: ['120'] }], 1);
  assert.ok(done.streets[0].path.every((p) => Math.abs(p[1]) < 0.01), 'no hook off the line to the other gate');
  // A long way on past the last stop is the bus's way round to turn (the 323 on Olympia Ave): drawn to its tip, not cut or led back.
  const on = { cls: 'c30', routes: '323', path: [[0, 0], [300, 0]] };
  const far = termini([on], [{ at: [60, 4], routes: ['323'] }, { at: [0, 0], routes: ['323'] }], 1);
  assert.deepEqual(far.streets[0].path.at(-1).map(Math.round), [300, 0], 'the line runs on to where the bus turns');
  assert.ok(far.streets[0].path.every((p) => Math.abs(p[1]) < 0.01), 'and is not led back to the stop');
  assert.ok(far.ends.some((e) => Math.round(e.at[0]) === 300), 'its mark is at the tip');
});

test("RTD's stop groups: a stop's letter from its name, and a pair of streets that share letters and routes is one table", async () => {
  const { stopLetter, stopName, stopGroups, groupTitle, groupRows } = await import('../scripts/lib/sheets.mjs');
  assert.equal(stopLetter('Oak St & 1st Ave [ X Stop ]'), 'X');
  assert.equal(stopLetter('Oak St & 1st Ave'), null, 'a stop RTD names without a letter has none');
  assert.equal(stopName('Oak St & 1st Ave [ X Stop ]'), 'Oak St & 1st Ave');
  const stop = (name, lines) => point({ name, lines }, [-105, 39.75]);
  const groups = stopGroups(all([
    stop('Oak St & 1st Ave [ X Stop ]', '5 7'), stop('Oak St & 2nd Ave [ Y Stop ]', '9'), stop('Oak St & 3rd Ave', '21'),
    stop('Elm St & 1st Ave [ X Stop ]', '7 11'), stop('Elm St & 2nd Ave [ Y Stop ]', '9 13'),
    // Another street with lettered stops but no route in common with these: a table of its own.
    stop('Pine St & 1st Ave [ A Stop ]', '40'),
  ]));
  assert.equal(groups.length, 2);
  const [pair] = groups.filter((g) => g.streets.length === 2);
  assert.deepEqual(pair.streets, ['Elm St', 'Oak St']);
  assert.equal(pair.title, 'Elm & Oak St');
  assert.deepEqual(pair.rows, [{ letter: 'X', routes: ['5', '7', '11'] }, { letter: 'Y', routes: ['9', '13'] }]);
  assert.equal(groupRows(pair.rows), 'X 5 7 11 | Y 9 13');
  assert.deepEqual(pair.byStreet['Oak St'], [{ letter: 'X', routes: ['5', '7'] }, { letter: 'Y', routes: ['9'] }]);
  assert.equal(pair.stops.length, 4, 'the unlettered stop is in no table');
  assert.equal(groups.find((g) => g !== pair).title, 'Pine St');
  assert.equal(groupTitle(['Oak Street', 'Elm Avenue']), 'Oak St & Elm Ave', 'streets of different kinds keep their own');
  assert.deepEqual(stopGroups(all([stop('Oak St & 1st Ave', '5')])), [], 'no letters: no tables');
});

test('on sheet 3 a lettered pair gets one key in place of its route lists, its letters on its streets; with no letters, the lists stay', () => {
  // Two one-way streets 50 px apart carrying the same six routes, each stop serving two of them.
  const routes = '1 2 3 4 5 6';
  const street = (y) => line({ mode: 'bus', cls: 'c10', routes, n: 6, hw: 5, zoom: 'near' }, [at3(0, y), at3(900, y)]);
  const lettered = (named) => ['Oak', 'Elm'].flatMap((name, k) => [0, 1, 2, 3, 4, 5].map((i) => {
    const letter = 'XYZ'[i % 3];
    return point({ id: `${name}${i}`, name: `${name} St & ${i + 1}th Ave${named ? ` [ ${letter} Stop ]` : ''}`, lines: ['1 2', '3 4', '5 6'][i % 3] }, at3(150 + i * 110, k * 50));
  }));
  const draw = (named) => drawSheet({ routes: all([]), stations: all([]), terminals: null, streets: all([street(0), street(50)]), stops: all(lettered(named)) }, near).features;
  const kinds = (features, kind) => features.filter((f) => f.properties.kind === kind);

  const plain = draw(false);
  assert.equal(plain.filter((f) => String(f.properties.kind).startsWith('group')).length, 0, 'no letters: no key');
  assert.ok(kinds(plain, 'bus-label').some((f) => f.properties.label === '1, 2, 3, 4, 5, 6'), "no letters: today's lists");

  const grouped = draw(true);
  // The table is a key on the screen (main.js, placeKey), not a plate on the map (#198).
  for (const gone of ['group-plate', 'group-area', 'group-badge', 'group-text', 'group-leader', 'group-bracket']) assert.equal(kinds(grouped, gone).length, 0, `no ${gone} on the map`);
  const [key, ...more] = kinds(grouped, 'group-key');
  assert.equal(more.length, 0, 'one key for the pair');
  assert.equal(key.properties.title, 'Elm & Oak St');
  assert.equal(key.properties.rows, 'X 1 2 | Y 3 4 | Z 5 6');
  // Where its lettered stops are, so the page shows the key when one is on the screen.
  assert.equal(key.geometry.type, 'MultiPoint');
  assert.equal(key.geometry.coordinates.length, 12);
  assert.equal(kinds(grouped, 'group-stop').length, 12, 'each lettered stop shows its letter on its street');
  assert.equal(kinds(grouped, 'bus-label').length, 0, 'the long lists are gone');
  assert.ok(kinds(grouped, 'bus').every((f) => f.properties.groups === 'X 1 2 | Y 3 4 | Z 5 6'), 'a tap on either street gives its routes by letter');
});

test('on sheet 2 a lettered pair gets the key too, with no box or hairline on the map and no letters on its streets', () => {
  const city = SHEETS.find((s) => s.id === 2);
  const origin = toPx([-105, 39.75], city.zoom);
  const at = (x, y) => toLonLat([origin[0] + x, origin[1] + y], city.zoom);
  const routes = '1 2 3 4 5 6';
  const street = (y) => line({ mode: 'bus', cls: 'c10', routes, n: 6, hw: 5, zoom: 'far' }, [at(0, y), at(240, y)]);
  const lettered = ['Oak', 'Elm'].flatMap((name, k) => [0, 1, 2, 3, 4, 5].map((i) => {
    const letter = 'XYZ'[i % 3];
    return point({ id: `${name}${i}`, name: `${name} St & ${i + 1}th Ave [ ${letter} Stop ]`, lines: ['1 2', '3 4', '5 6'][i % 3] }, at(90 + i * 12, k * 12));
  }));
  const features = drawSheet({ routes: all([]), stations: all([]), terminals: null, streets: all([street(0), street(12)]), stops: all(lettered) }, city).features;
  const kinds = (kind) => features.filter((f) => f.properties.kind === kind);
  for (const gone of ['group-plate', 'group-area', 'group-badge', 'group-text', 'group-leader']) assert.equal(kinds(gone).length, 0, `no ${gone} on the map`);
  assert.equal(kinds('group-key').length, 1, 'one key for the pair');
  assert.equal(kinds('group-key')[0].properties.rows, 'X 1 2 | Y 3 4 | Z 5 6', 'the key gives the full table');
  assert.equal(kinds('group-key')[0].geometry.coordinates.length, 12);
  assert.equal(kinds('group-stop').length, 0, 'no letters on the streets on sheet 2');
});

// Two one-way streets 50 px apart on sheet 3 carrying the same six routes, each lettered stop
// serving two of them, with cross streets (`across`, x in pixels) and stops at `xs` on each.
const lettered3 = ({ across = [], xs = [150, 260, 370, 480, 590, 700], extra = [] } = {}, sheet3 = near) => {
  const street = (y) => line({ mode: 'bus', cls: 'c10', routes: '1 2 3 4 5 6', n: 6, hw: 5, zoom: 'near' }, [at3(0, y), at3(900, y)]);
  const cross = (x) => line({ mode: 'bus', cls: 'c30', routes: '99', n: 1, hw: 30, zoom: 'near' }, [at3(x, -30), at3(x, 80)]);
  const stop = (name, k, i, x) => {
    const letter = 'XYZ'[i % 3];
    return point({ id: `${name}${k}`, name: `${name} St & ${k + 1}th Ave [ ${letter} Stop ]`, lines: ['1 2', '3 4', '5 6'][i % 3] }, at3(x, name === 'Oak' ? 0 : 50));
  };
  const stops = ['Oak', 'Elm'].flatMap((name) => xs.map((x, i) => stop(name, i, i, x)));
  stops.push(...extra.map(([i, x], k) => stop('Oak', 100 + k, i, x)));
  return drawSheet({ routes: all([]), stations: all([]), terminals: null, streets: all([street(0), street(50), ...across.map(cross)]), stops: all(stops) }, sheet3).features;
};
const kinds3 = (features, kind) => features.filter((f) => f.properties.kind === kind);
const px3 = (f) => { const p = toPx(f.geometry.coordinates, near.zoom); return [p[0] - origin3[0], p[1] - origin3[1]]; };

test('on sheet 3 every lettered stop shows its letter in a square on its street, off the cross streets, and none is dropped', () => {
  // A cross street right at the first stops' place, and two Oak St stops a few pixels apart.
  const features = lettered3({ across: [150], extra: [[1, 405]] });
  const squares = kinds3(features, 'group-stop');
  assert.equal(squares.length, 13, 'every lettered stop on both streets');
  for (const [y, letters] of [[0, 'XYZYXYZ'], [50, 'XYZXYZ']]) {
    const mine = squares.filter((f) => Math.abs(px3(f)[1] - y) < 1).sort((p, q) => px3(p)[0] - px3(q)[0]);
    assert.equal(mine.map((f) => f.properties.letter).join(''), letters, 'in order along the street, on its line');
  }
  const side = SIZES.group.badge + 2 * SIZES.groupStreetRim;
  for (const f of squares) assert.ok(Math.abs(px3(f)[0] - 150) >= side / 2 + busWide('c30', near) / 2, 'off the cross street');
  const close = squares.filter((f) => px3(f)[1] < 1 && Math.abs(px3(f)[0] - 400) < 30).map((f) => px3(f)[0]);
  assert.equal(close.length, 2, 'both close stops keep their squares');
  assert.ok(Math.abs(close[0] - close[1]) >= side + SIZES.groupStreetApart, 'moved apart along the street');
  const tap = squares.find((f) => f.properties.letter === 'Y');
  assert.equal(tap.properties.routes, '3, 4', 'a tap gives its routes');
  // The fourth sheet draws its stops, with their own letters, and no squares; no sheet draws a bracket.
  const s4 = lettered3({ across: [150] }, SHEETS.find((s) => s.id === 4));
  assert.equal(kinds3(s4, 'group-stop').length, 0);
  assert.equal(kinds3(s4, 'group-bracket').length + kinds3(features, 'group-bracket').length, 0);
});

test('the whole district names only the hub and each line\'s far end, inward, with the far ends\' letters (#152)', () => {
  const whole = SHEETS.find((s) => s.whole);
  const ink = (route) => ({ route, color: '#57C1E9' });
  const mark = (id, name, [x, y], ending, extra = {}) => ({ id, name, lines: ending.join(' '), count: Math.max(1, ending.length), ends: [[x, y - 5], [x, y + 5]], more: [], span: 10, fat: false,
    end: ending.length > 0, bars: [{ ends: [[x, y - 5], [x, y + 5]], ending: ending.map(ink) }], ...extra });
  // A runs from the hub east to the airport, B north-west, E and R south; R starts at Mid, L stops just past the hub.
  const marks = [
    mark(1, 'Hub', [500, 500], ['A', 'B', 'E', 'L'], { hub: true }),
    mark(2, 'Airport', [900, 500], ['A']),
    mark(3, 'West', [300, 300], ['B']),
    mark(4, 'South', [700, 800], ['E', 'R']),
    mark(5, 'Mid', [700, 500], ['R']),
    mark(6, 'Near', [512, 500], ['L']),
  ];
  const lines = [[[500, 500], [900, 500]], [[500, 500], [300, 300]], [[500, 500], [700, 800]], [[700, 500], [700, 800]], [[500, 500], [512, 500]]].map((p) => ({ paths: [p] }));
  const set = names(marks, lines, [], whole);
  assert.deepEqual(set.map((n) => n.mark.name).sort(), ['Airport', 'Hub', 'South', 'West'], 'Mid is only R\'s near end; Near is within the hub\'s reach');
  assert.equal(set.find((n) => n.mark.name === 'South').letters.map((l) => l.route).join(''), 'ER');
  assert.equal(set.find((n) => n.mark.name === 'Hub').letters.map((l) => l.route).join(''), 'L', 'L\'s far end is left to the hub\'s name, so the hub carries its letter (#168)');
  assert.equal(set.find((n) => n.mark.name === 'West').letters.map((l) => l.route).join(''), 'B', 'one line\'s far end carries its letter too');
  const airport = set.find((n) => n.mark.name === 'Airport');
  assert.ok(airport.box[2] <= 901, `the airport's name turns in from the network's east end (${airport.box})`);
  // The sheet the page opens on names every line end, as before.
  const opening = SHEETS.find((s) => s.opens);
  assert.ok(names(marks, lines, [], opening).some((n) => n.mark.name === 'Mid'));
});

test('RTD\'s boundary mask becomes the district: its cut-outs, the places in them not in the district as holes (#152)', () => {
  const square = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n], [w, s]];
  const mask = { type: 'FeatureCollection', features: [
    { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: [
      [square(-110, 35, -100, 42), square(-105.2, 39.5, -104.8, 39.9), square(-104, 39, -103.999, 39.001)],
      [square(-105.0, 39.7, -104.95, 39.75)],
    ] } },
  ] };
  const d = districtShape(mask);
  assert.equal(d.type, 'MultiPolygon');
  assert.equal(d.coordinates.length, 1, 'the speck smaller than a square kilometre is dropped');
  assert.equal(d.coordinates[0].length, 2, 'the district with its one hole');
  assert.deepEqual(d.coordinates[0][0].map(([x]) => x).sort((a, b) => a - b).at(0), -105.2);
  const plain = districtShape({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [square(-105.2, 39.5, -104.8, 39.9)] } }] });
  assert.equal(plain.coordinates[0][0].length, 5, 'a boundary that is no mask is the district itself');
  assert.equal(districtShape(null), null);
});

test('the frame of the whole district holds its rail and its names\' boxes, not the bus streets past them (#152)', () => {
  const whole = SHEETS.find((s) => s.whole);
  const o = toPx([-105, 39.75], whole.zoom);
  const ll = (x, y) => toLonLat([o[0] + x, o[1] + y], whole.zoom);
  // Chris, 2026-11-18: framing the whole network, out to Nederland's bus, left it too small on a phone.
  const drawn = all([line({ kind: 'rail' }, [ll(0, 0), ll(100, 0)]), point({ kind: 'station', shape: 'name', bx: '6,-6,80,6' }, ll(100, 0)), point({ kind: 'station', shape: 'name', alt: '|1|', bx: '6,-6,500,6' }, ll(100, 0)),
    line({ kind: 'bus', routes: 'NB' }, [ll(0, 0), ll(-400, -90)]), line({ kind: 'route-line', routes: 'NB' }, [ll(0, 0), ll(-400, -90)])]);
  const [w, s, e, n] = sheetExtent(drawn, whole);
  const [west, north] = toPx([w, n], whole.zoom);
  const [east, south] = toPx([e, s], whole.zoom);
  assert.ok(Math.abs(west - o[0]) < 0.5 && Math.abs(east - (o[0] + 180)) < 0.5, `east to the name's end, not its second place's (${east - o[0]})`);
  assert.ok(Math.abs(north - (o[1] - 6)) < 0.5 && Math.abs(south - (o[1] + 6)) < 0.5);
});

test('on the whole district a name\'s letters are held to it in pixels, at its station (#152)', () => {
  // The page rests that sheet closer than it is drawn on a wide screen: letters set on the ground
  // drifted off their names there (Ward Road's G, RidgeGate's E and R, on a desktop).
  const whole = SHEETS.find((s) => s.whole);
  const o = toPx([-105, 39.75], whole.zoom);
  const ll = (x, y) => toLonLat([o[0] + x, o[1] + y], whole.zoom);
  const routes = all([
    line({ mode: 'rail', route: 'A', color: '#57C1E9', slot: 0 }, [ll(0, 0), ll(300, 0)]),
    line({ mode: 'rail', route: 'B', color: '#C4D600', slot: 0 }, [ll(0, 0), ll(0, 300)]),
  ]);
  const stations = all([
    point({ id: 1, name: 'Union Station', served: true, hub: true, lines: 'A B' }, ll(0, 0)),
    point({ id: 2, name: 'East End', served: true, lines: 'A', end: true }, ll(300, 0)),
    point({ id: 3, name: 'South End', served: true, lines: 'B', end: true }, ll(0, 300)),
  ]);
  const drawn = drawSheet({ routes, stations, streets: all([]) }, whole).features;
  const held = drawn.filter((f) => f.properties.kind === 'letter' && f.properties.held);
  assert.ok(held.length > 0, 'the far ends carry their letters');
  for (const f of held) {
    const name = drawn.find((n) => n.properties.shape === 'name' && n.properties.nid === f.properties.nid);
    assert.deepEqual(f.geometry.coordinates, name.geometry.coordinates, 'at its name\'s station');
    assert.ok(f.properties.px.every(Number.isFinite) && f.properties.em.every(Number.isFinite));
    // Its letter is the disc's offset in the letter's own size, a little below the disc's middle.
    const size = SIZES.nameLetter[whole.id] * SIZES.letterText;
    assert.ok(Math.abs(f.properties.em[0] - f.properties.px[0] / size) < 0.01 && Math.abs(f.properties.em[1] - f.properties.px[1] / size - SIZES.letterLift) < 0.01);
  }
  const closer = drawSheet({ routes, stations, streets: all([]) }, SHEETS.find((s) => s.opens)).features;
  assert.ok(!closer.some((f) => f.properties.held), 'the other sheets rest at the zoom they are drawn at: their letters stay on the ground');
});

test('chips of lines ending together at one station are spaced, not stacked on the station (#536)', () => {
  const whole = SHEETS.find((s) => s.whole);
  const o = toPx([-105, 39.75], whole.zoom);
  const ll = (x, y) => toLonLat([o[0] + x, o[1] + y], whole.zoom);
  const routes = all([
    line({ mode: 'rail', route: 'A', color: '#57C1E9', slot: 0 }, [ll(0, 0), ll(300, 0)]),
    line({ mode: 'rail', route: 'B', color: '#C4D600', slot: 0 }, [ll(0, 0), ll(300, 0)]),
  ]);
  const stations = all([
    point({ id: 1, name: 'Union Station', served: true, hub: true, lines: 'A B' }, ll(0, 0)),
    point({ id: 2, name: 'Shared End', served: true, lines: 'A B', end: true }, ll(300, 0)),
  ]);
  const drawn = drawSheet({ routes, stations, streets: all([]) }, whole).features;
  const endNid = drawn.find((f) => f.properties.shape === 'name' && f.properties.id === 2)?.properties.nid;
  const held = drawn.filter((f) => f.properties.kind === 'letter' && f.properties.held && f.properties.nid === endNid);
  assert.deepEqual(held.map((f) => f.properties.route).sort(), ['A', 'B'], 'both lines ending together carry a chip');
  const [a, b] = held;
  const apart = Math.hypot(a.properties.px[0] - b.properties.px[0], a.properties.px[1] - b.properties.px[1]);
  const r = SIZES.nameLetter[whole.id];
  assert.ok(apart >= 2 * r, `chips sit apart (${apart}px), not stacked (${a.properties.px} / ${b.properties.px})`);
  assert.ok(Math.abs((a.properties.px[0] + b.properties.px[0]) / 2) < 1, 'the pair is centred on the station across its end');
  // A centred chip may sit at the station's height only where that clears its name's
  // text (#547/#445); where it would cover a glyph the row stays at its placed height.
  // The measured box below is the check that the chips as drawn are the chips measured.
  const names = drawn.filter((f) => f.properties.shape === 'name' && f.properties.id === 2);
  const at = toPx(names[0].geometry.coordinates, whole.zoom);
  const [bx0, by0, bx1, by1] = names[0].properties.bx.split(',').map(Number);
  const box = [at[0] + bx0, at[1] + by0, at[0] + bx1, at[1] + by1];
  for (const c of [a, b]) {
    const cx = at[0] + c.properties.px[0], cy = at[1] + c.properties.px[1];
    assert.ok(cx >= box[0] - 1 && cx <= box[2] + 1 && cy >= box[1] - 1 && cy <= box[3] + 1, 'the measured name box follows the chips as drawn, not the row as first placed');
  }
});

test('a line-end sign sets its chips off the line on its chosen side, spaced by their rim (#924)', () => {
  // RidgeGate: E and R end together. Before, the row was centred on the station, so one
  // chip sat on the line and its tick (the T at Lincoln did). The build now chooses a side
  // (labels.mjs) and the sign is laid out there, clear of the line, spaced by the disc as
  // drawn (casing rim included) so no two chips overlap.
  const r = 6;
  const R = r + SIZES.nameLetterRim;
  const p = [100, 100];
  const centred = signChips(p, 3, null, r);
  assert.ok(Math.abs(centred[1][0] - p[0]) < 1e-9 && centred[1][1] === p[1], 'no side: the middle chip sits on the line and its tick');
  assert.ok(Math.hypot(centred[0][0] - centred[1][0], centred[0][1] - centred[1][1]) >= 2 * R, 'chips are spaced by the disc as drawn, rim included, so they do not overlap');
  for (const anchor of ['left', 'right', 'top', 'bottom', 'top-left', 'top-right', 'bottom-left', 'bottom-right']) {
    const row = signChips(p, 3, anchor, r);
    for (let i = 0; i < row.length; i++) {
      assert.ok(Math.hypot(row[i][0] - p[0], row[i][1] - p[1]) >= R, `${anchor}: chip ${i} clears the line's end`);
      for (let j = i + 1; j < row.length; j++) {
        assert.ok(Math.hypot(row[i][0] - row[j][0], row[i][1] - row[j][1]) >= 2 * R, `${anchor}: chips ${i} and ${j} do not overlap`);
      }
    }
  }
});

test('a station\'s own letters never cover its name: the row moves, the name stays (#547)', () => {
  // Seven lines ending together at a terminus, arriving diagonally: the name is set
  // beside the bar and the row of letters is centred on the station, which put the
  // row across the name's first letters ("…on Station" at the opening view).
  const opens = SHEETS.find((s) => s.opens);
  const o = toPx([-105, 39.75], opens.zoom);
  const ll = (x, y) => toLonLat([o[0] + x, o[1] + y], opens.zoom);
  const routesAll = ['A', 'B', 'G', 'N', 'C', 'E', 'W'].map((route, i) =>
    line({ mode: 'rail', route, color: '#57C1E9', slot: i - 3 }, [ll(-260, 260), ll(0, 0)]));
  const drawn = drawSheet({
    routes: all(routesAll),
    stations: all([
      point({ id: 1, name: 'Terminal Station', served: true, lines: 'A B G N C E W', end: true }, ll(0, 0)),
      point({ id: 2, name: 'Southwest End', served: true, lines: 'A B G N C E W' }, ll(-260, 260)),
    ]),
    streets: all([]), terminals: null, stops: all([]),
  }, opens, { continuous: true }).features;
  const name = drawn.find((f) => f.properties.shape === 'name' && f.properties.id === 1 && !f.properties.alt && !f.properties.railAlt);
  assert.ok(name, 'the terminus is named');
  const chips = drawn.filter((f) => f.properties.kind === 'letter' && f.properties.small && f.properties.nid === name.properties.nid && !f.properties.railAlt);
  assert.deepEqual(chips.map((f) => f.properties.route).sort(), ['A', 'B', 'C', 'E', 'G', 'N', 'W'], 'every ending line keeps its letter');
  // The name's own words: its measured box of words alone (tx, #947), which the
  // letter group must stay clear of wherever the group is set around it.
  const r = SIZES.nameLetter[opens.id];
  const text = String(name.properties.tx).split(',').map(Number);
  const base = toPx(name.geometry.coordinates, opens.zoom);
  for (const f of chips) {
    const at = toPx(f.geometry.coordinates, opens.zoom);
    const centre = f.properties.px ? [at[0] + f.properties.px[0] - base[0], at[1] + f.properties.px[1] - base[1]] : [at[0] - base[0], at[1] - base[1]];
    const over = centre[0] + r > text[0] && centre[0] - r < text[2] && centre[1] + r > text[1] && centre[1] - r < text[3];
    assert.ok(!over, `letter ${f.properties.route} at ${centre.map((v) => v.toFixed(1))} covers the name's text ${text.map((v) => v.toFixed(1))}`);
  }
});

test('a hub\'s row of line letters is one compact group: spaced by the drawn disc, in balanced rows (#950)', () => {
  // Seven lines ending under one name at the opening view: they were one long row
  // whose chip pitch (2r + 2) ignored the casing rim, so discs overlapped and the
  // row stretched across the hub. The row is now balanced rows of at most four,
  // each chip spaced by the disc as the eye draws it.
  const opens = SHEETS.find((s) => s.opens);
  const o = toPx([-105, 39.75], opens.zoom);
  const ll = (x, y) => toLonLat([o[0] + x, o[1] + y], opens.zoom);
  const routes = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
  const routesAll = routes.map((route, i) =>
    line({ mode: 'rail', route, color: '#57C1E9', slot: i - 3 }, [ll(0, 0), ll(-160 + i * 50, 220)]));
  const drawn = drawSheet({
    routes: all(routesAll),
    stations: all([point({ id: 1, name: 'Big Hub', served: true, hub: true, end: true, lines: routes.join(' ') }, ll(0, 0))]),
    streets: all([]), terminals: null, stops: all([]),
  }, opens, { continuous: true }).features;
  const name = drawn.find((f) => f.properties.shape === 'name' && f.properties.id === 1 && !f.properties.alt && !f.properties.railAlt);
  assert.ok(name, 'the hub is named');
  const chips = drawn.filter((f) => f.properties.kind === 'letter' && f.properties.small && f.properties.nid === name.properties.nid && !f.properties.railAlt);
  assert.deepEqual(chips.map((f) => f.properties.route).sort(), routes, 'every line ending at the hub keeps its letter');
  const r = SIZES.nameLetter[opens.id];
  const extent = chipExtent(r);
  const mark = toPx(name.geometry.coordinates, opens.zoom);
  const at = chips.map((f) => [mark[0] + f.properties.px[0], mark[1] + f.properties.px[1]]);
  for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
    const apart = Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1]);
    assert.ok(apart >= extent, `${chips[i].properties.route} and ${chips[j].properties.route} are ${apart.toFixed(1)}px apart, the drawn disc is ${extent}px: they overlap`);
  }
  const rows = new Map();
  for (const p of at) { const k = Math.round(p[1] * 10) / 10; rows.set(k, [...(rows.get(k) ?? []), p]); }
  assert.deepEqual([...rows.values()].map((row) => row.length).sort(), [3, 4], 'seven chips read as two balanced rows, not one long line');
  const centres = [...rows.values()].map((row) => row.reduce((s, p) => s + p[0], 0) / row.length);
  assert.ok(Math.abs(centres[0] - centres[1]) < 0.1, 'the rows share one centre: the group reads as a block');
});

test('a district name wraps without losing words when its halo would sweep over unrelated rail', () => {
  const whole = SHEETS.find((s) => s.whole);
  const o = toPx([-105, 39.75], whole.zoom);
  const ll = (x, y) => toLonLat([o[0] + x, o[1] + y], whole.zoom);
  const lines = railLines(all([
    line({ mode: 'rail', route: 'A', color: '#57C1E9', slot: 0 }, [ll(0, 0), ll(600, 0)]),
    line({ mode: 'rail', route: 'B', color: '#C4D600', slot: 0 }, [ll(160, -150), ll(160, 150)]),
  ]), whole);
  const marks = stationMarks(all([
    point({ id: 1, name: 'Central', served: true, hub: true, lines: 'A' }, ll(0, 0)),
    point({ id: 2, name: 'Harbor Airport', served: true, lines: 'A', end: true }, ll(600, 0)),
  ]), lines, whole);
  const streets = [{ cls: 'c15', path: [ll(-100, 100), ll(250, 100)].map((p) => toPx(p, whole.zoom)) }];
  const first = names(marks, lines, [], whole, streets);
  const placed = first.find((n) => n.mark.id === 2);
  assert.ok(placed?.arrow, 'the far name retains its directional arrow');
  assert.ok(placed.text.includes('\n'), 'a short name can wrap to clear the unrelated rail');
  assert.equal(placed.text.replace(/\s+/g, ' '), 'Harbor Airport', 'every word is preserved');
  const scale = 2 ** (LOWEST - whole.zoom);
  const left = placed.at[0] + (placed.box[0] - placed.at[0]) / scale;
  assert.ok(left > o[0] + 160 + (SIZES.rail[whole.id] / 2 + 2) / scale, 'the name and halo stay east of the unrelated rail at minimum zoom');
  assert.deepEqual(names(marks, lines, [], whole, streets), first, 'the same inputs give the same placements');
});

test('on the whole district a name moves or drops where a neighbouring end chip sweeps onto it (#682)', () => {
  // The rested whole-district camera is closer-out than the sheet is drawn at: the ground
  // shrinks toward each station while the name and a neighbouring end station's held chip
  // stay fixed-size, so a name clear of that chip at build zoom can have its glyphs covered
  // there. The chip and its station never move; the name gives way.
  const whole = SHEETS.find((s) => s.whole);
  const o = toPx([-105, 39.75], whole.zoom);
  const ll = (x, y) => toLonLat([o[0] + x, o[1] + y], whole.zoom);
  const routes = all([
    line({ mode: 'rail', route: 'W', color: '#009DAA', slot: 0 }, [ll(300, 150), ll(0, 0)]),
    line({ mode: 'rail', route: 'G', color: '#F6B221', slot: 0 }, [ll(300, 150), ll(42, -49)]),
  ]);
  const lines = railLines(routes, whole);
  const marks = stationMarks(all([
    point({ id: 1, name: 'Hub Station', served: true, hub: true, lines: 'W G' }, ll(300, 150)),
    point({ id: 2, name: 'Elmwood CO Government-North', served: true, lines: 'W', end: true }, ll(0, 0)),
    point({ id: 3, name: 'Orchard Ridge / Ward Road', served: true, lines: 'G', end: true }, ll(42, -49)),
  ]), lines, whole);
  const P = (pts) => pts.map(([x, y]) => [o[0] + x, o[1] + y]);
  // Bus streets west and south of the first station leave it only the north side, toward the
  // neighbouring end station — the way the real name is forced by its lines and streets.
  const streets = [
    { cls: 'c15', routes: '5', path: P([[-70, -130], [-70, 90]]) },
    { cls: 'c15', routes: '5', path: P([[-170, 42], [150, 42]]) },
  ];
  const set = names(marks, lines, [], whole, streets);
  const other = set.find((n) => n.mark.id === 3);
  assert.ok(other?.letters.some((l) => l.route === 'G'), 'the neighbouring end station keeps its chip');
  assert.deepEqual(other.at.map((v, i) => Math.round(v - o[i % 2])), [42, -49], 'the neighbouring station does not move');
  const victim = set.find((n) => n.mark.id === 2);
  if (!victim) return;
  const r = SIZES.nameLetter[whole.id];
  const centre = other.at;
  const gapTo = (box) => Math.hypot(Math.max(box[0] - centre[0], 0, centre[0] - box[2]), Math.max(box[1] - centre[1], 0, centre[1] - box[3]));
  assert.ok(gapTo(victim.textBox) > r, 'control: clear of the chip at the sheet zoom it is drawn at');
  const scale = 2 ** (LOWEST - whole.zoom);
  const low = victim.textBox.map((v, i) => victim.at[i % 2] + (v - victim.at[i % 2]) / scale);
  const air = 2 / scale;
  const swept = [Math.min(victim.textBox[0], low[0]) - air, Math.min(victim.textBox[1], low[1]) - air,
    Math.max(victim.textBox[2], low[2]) + air, Math.max(victim.textBox[3], low[3]) + air];
  assert.ok(gapTo(swept) > r / scale, 'the name moves or drops: its swept text box stays clear of the neighbouring chip disc at swept scale');
});

test('district rail exclusions cover the corridor without changing its real geometry', () => {
  const whole = SHEETS.find((s) => s.whole), next = SHEETS.find((s) => s.opens);
  const origin = toPx([-105, 39.75], whole.zoom);
  const ll = (x, y) => toLonLat([origin[0] + x, origin[1] + y], whole.zoom);
  const rail = line({ kind: 'rail', slot: -2 }, [ll(0, 0), ll(30, 0)]);
  const input = [rail, { ...rail, properties: { kind: 'rail', slot: 1 } }];
  const original = structuredClone(input);
  const rooms = railKeepout(input, whole);
  assert.ok(rooms.length > 0, 'city labels have built point exclusions');
  assert.ok(rooms.every((f) => f.geometry.type === 'MultiPoint' && f.properties.room === 2 * (SIZES.rail[next.id] + SIZES.gap[next.id])), 'overlapping spines share their widest corridor');
  const points = rooms.flatMap((f) => f.geometry.coordinates.map((c) => toPx(c, whole.zoom)));
  const scale = 2 ** (next.zoom - whole.zoom);
  for (let x = 0; x <= 30; x += 0.5) assert.ok(Math.min(...points.map((p) => dist(p, [origin[0] + x, origin[1]]))) * scale < 4, 'continuous coverage up to the next drawing');
  assert.deepEqual(input, original, 'rail features are untouched');
  assert.deepEqual(railKeepout(input, next), [], 'higher drawings are unchanged');
});

test('the whole district is framed on the frequent network, and a line running on past it is named where it leaves (#152)', () => {
  // Chris, 2026-11-18: his view of the whole district on a phone, "but with a fix to the label, so
  // that you can see that it's Denver airport off to the side".
  const frame = wholeFrame([{ cls: 'c15', path: [[0, 0], [200, 0]] }, { cls: 'c30', path: [[-500, 0], [0, 0]] }], [[[0, -50], [0, 300]], [[0, 0], [600, 0], [600, -400]]]);
  assert.deepEqual(frame, [0, -50, 200, 300], 'the frequent streets side to side, the rail within them top to bottom; hourly streets and rail past the sides left out');
  // Chris, 2026-11-20: Longmont, served by hourly buses between the frequent network's sides, was cut off.
  const north = wholeFrame([{ cls: 'c15', path: [[0, 0], [200, 0]] }, { cls: 'c60', path: [[100, 0], [100, -400]] }, { cls: 'c60', path: [[-300, 0], [-300, -900]] }], [[[0, -50], [0, 300]]]);
  assert.deepEqual(north, [0, -400, 200, 300], 'an hourly street between the sides is in, top to bottom; one out past them is not');
  assert.deepEqual(wholeFrame([], [[[0, 0], [10, 20]]]), [0, 0, 10, 20], 'no frequent bus: the rail');
  assert.deepEqual(crossingX([[[0, 0], [100, 50], [100, 300]], [[0, 0], [100, -40]]], 50, [100, 60]), [50, 25], 'the crossing nearest the end');
  assert.equal(crossingX([[[0, 0], [40, 0]]], 50, [0, 0]), null);

  const whole = SHEETS.find((s) => s.whole);
  const o = toPx([-105, 39.75], whole.zoom);
  const ll = (x, y) => toLonLat([o[0] + x, o[1] + y], whole.zoom);
  const routes = all([
    line({ mode: 'rail', route: 'A', color: '#57C1E9', slot: 0 }, [ll(0, 0), ll(600, 0)]),
    line({ mode: 'rail', route: 'B', color: '#C4D600', slot: 0 }, [ll(0, 0), ll(0, 300)]),
  ]);
  const stations = all([
    point({ id: 1, name: 'Union Station', served: true, hub: true, lines: 'A B' }, ll(0, 0)),
    point({ id: 2, name: 'East End', served: true, lines: 'A', end: true }, ll(600, 0)),
    point({ id: 3, name: 'South End', served: true, lines: 'B', end: true }, ll(0, 300)),
  ]);
  const streets = all([line({ mode: 'bus', cls: 'c15', routes: '1', n: 1, hw: 15, zoom: 'far' }, [ll(-100, 100), ll(250, 100)])]);
  const drawn = drawSheet({ routes, stations, streets, terminals: null }, whole);
  const named = (n) => drawn.features.find((f) => f.properties.shape === 'name' && f.properties.name === n && !f.properties.alt);
  const east = named('East End');
  const at = toPx(east.geometry.coordinates, whole.zoom);
  assert.equal(east.properties.text, 'East End', 'on one row');
  const reach = SIZES.namePointer.reach;
  assert.ok(Math.abs(at[0] - (o[0] + 250 + reach)) < 1 && Math.abs(at[1] - o[1]) < 4, 'set on its line where it goes off a phone, just past the frame, not at its end');
  // Its arrow is held to it, on the frame's side of the name, turned toward the end itself.
  const arrow = drawn.features.find((f) => f.properties.kind === 'pointer' && f.properties.nid === east.properties.nid);
  assert.ok(arrow, 'it carries an arrow');
  assert.deepEqual(arrow.geometry.coordinates, east.geometry.coordinates);
  const [bx0, , bx1] = east.properties.bx.split(',').map(Number);
  assert.ok(arrow.properties.px[0] > bx0 + (bx1 - bx0) / 2 && arrow.properties.px[0] <= bx1, 'at the name\'s end toward the edge');
  const tip = [at[0] + arrow.properties.px[0], at[1] + arrow.properties.px[1]];
  const toward = (Math.atan2(o[1] - tip[1], o[0] + 600 - tip[0]) * 180) / Math.PI;
  assert.ok(Math.abs(arrow.properties.turn - toward) <= 1, `turned to the end: ${arrow.properties.turn}° vs ${toward.toFixed(1)}°`);
  const [, , e] = sheetExtent(drawn, whole);
  assert.ok(e < ll(600, 0)[0] && e >= ll(249, 0)[0], 'the frame stops at the frequent network, short of the end');
  assert.ok(!drawn.features.some((f) => f.properties.kind === 'pointer' && f.properties.name === 'South End'), 'an end inside the frame is named at its end, with no arrow');
  assert.ok(!drawSheet({ routes, stations, streets, terminals: null }, SHEETS.find((s) => s.opens)).features.some((f) => f.properties.kind === 'pointer'), 'only the whole district points');
});

test('a far end past the frame stands level with its line, its arrow on the line (#579)', () => {
  // At zoom 9 from a phone's opening centre the airport's pointing name floated in
  // empty ground off its line, its arrow pointing right across empty map: the
  // name must sit level with the line it leaves, arrow along it, so it reads as
  // "this line, on to there", whole or (in the page, past the screen edge) not at all.
  const whole = SHEETS.find((s) => s.whole);
  const o = toPx([-105, 39.75], whole.zoom);
  const ll = (x, y) => toLonLat([o[0] + x, o[1] + y], whole.zoom);
  const routes = all([
    line({ mode: 'rail', route: 'A', color: '#57C1E9', slot: 0 }, [ll(0, 0), ll(600, 0)]),
    line({ mode: 'rail', route: 'B', color: '#C4D600', slot: 0 }, [ll(0, 0), ll(0, 300)]),
  ]);
  const stations = all([
    point({ id: 1, name: 'Union Station', served: true, hub: true, lines: 'A B' }, ll(0, 0)),
    point({ id: 2, name: 'East End', served: true, lines: 'A', end: true }, ll(600, 0)),
    point({ id: 3, name: 'South End', served: true, lines: 'B', end: true }, ll(0, 300)),
  ]);
  const streets = all([line({ mode: 'bus', cls: 'c15', routes: '1', n: 1, hw: 15, zoom: 'far' }, [ll(-100, 100), ll(250, 100)])]);
  const drawn = drawSheet({ routes, stations, streets, terminals: null }, whole);
  const east = drawn.features.find((f) => f.properties.shape === 'name' && f.properties.name === 'East End' && !f.properties.alt);
  const arrow = drawn.features.find((f) => f.properties.kind === 'pointer' && f.properties.nid === east?.properties.nid);
  assert.ok(east && arrow, 'the far end past the frame is named, with an arrow held to it');
  assert.equal(east.properties.text, 'East End', 'named whole, on one row');
  const [, by0, , by1] = east.properties.bx.split(',').map(Number);
  assert.ok(by0 < 0 && by1 > 0, `its measured box straddles its line, so the name stands on it (${east.properties.bx})`);
  assert.ok(Math.abs(arrow.properties.px[1]) < 2, `its arrow sits on the line, level with the pin (${arrow.properties.px})`);
  assert.ok(Math.abs(arrow.properties.turn) <= 1, `its arrow turns along the line to the end (${arrow.properties.turn}°)`);
  assert.ok(!drawn.features.some((f) => f.properties.kind === 'pointer' && f.properties.name === 'South End'), 'an end inside the frame keeps its name at its end, with no arrow');
});

// The rule on the real network (#206): Dry Creek, where the E, R and T lines
// run side by side. The build's GTFS reading says all three stop there
// (scripts/lib/stations.mjs, stationService), and the sheet's bar crosses
// all three. The built data is not in git, so this runs only where it is.
{
  const { existsSync, readFileSync } = await import('node:fs');
  if (existsSync('public/data/routes.geojson')) {
    test('Dry Creek: the bar crosses the E, R and T lines that stop there (real data)', async () => {
      const read = (name) => JSON.parse(readFileSync(`public/data/${name}.geojson`, 'utf8'));
      const routes = read('routes');
      const stations = read('stations');
      const dry = stations.features.find((f) => f.properties.label === 'Dry Creek');
      assert.equal(dry.properties.lines, 'E R T', 'the build says E, R and T stop there');
      assert.ok(dry.properties.served);
      const sheet3 = SHEETS.find((s) => s.id === 3);
      const lines = railLines(routes, sheet3);
      const marks = stationMarks(stations, lines, sheet3, []);
      const mark = marks.find((m) => m.id === dry.properties.id);
      assert.ok(mark, 'a mark is drawn');
      assert.equal(mark.count, 3);
      const pitch = SIZES.rail[3] + SIZES.gap[3];
      // Half a pitch past each outer line's centre: three pitches across, not two.
      assert.ok(Math.abs(mark.span - 3 * pitch) < 0.5, `span ${mark.span.toFixed(1)}, want ${3 * pitch}`);
      const place = toPx(dry.geometry.coordinates, sheet3.zoom);
      for (const l of lines.filter((l) => ['R', 'E', 'T'].includes(l.route))) {
        const centre = nearest(l.paths[0], place).at;
        const toEnd = Math.min(dist(centre, mark.ends[0]), dist(centre, mark.ends[1]));
        assert.ok(toEnd > SIZES.rail[3] / 2 + SIZES.gap[3] / 4, `${l.route} is crossed whole, ${toEnd.toFixed(2)} px past its centre`);
      }
    });
  }
}

test('#349/#350: part-time streets carry their tier to the page and draw dashed/dotted in bus ink; frequent streets are solid ink at the overview, band and spine unchanged above it', async () => {
  const { sheetStyle, busInk } = await import('../public/js/sheets/style.js');
  const { evaluate } = await import('../public/js/evaluate.js');
  const peak = line({ mode: 'bus', cls: 'c60', routes: 'FF5', n: 0, pt: 1, tier: 'peak', hw: null }, [at(-400, -300), at(400, -300)]);
  const few = line({ mode: 'bus', cls: 'c60', routes: '9', n: 0, pt: 1, tier: 'limited', hw: null }, [at(-400, 300), at(400, 300)]);
  const drawn = drawSheet({ routes: all([]), stations: all([]), streets: all([peak, few]) }, SHEETS[1]).features.filter((f) => f.properties.kind === 'bus');
  assert.deepEqual(drawn.map((f) => f.properties.tier).sort(), ['limited', 'peak'], 'the build passes each part-time street its tier');
  for (const theme of ['light', 'dark']) {
    const layers = sheetStyle(theme).layers;
    const on = (id, props) => evaluate(layers.find((l) => l.id === id).filter, { props: { kind: 'bus', cls: 'c60', ...props }, state: { bus: '', rail: '' } });
    assert.ok(on('bus-part-time-1', { tier: 'peak' }) && !on('bus-part-time-1', { tier: 'limited' }), `${theme}: rush hours dashed`);
    assert.ok(on('bus-limited-1', { tier: 'limited' }), `${theme}: a few trips dotted`);
    assert.ok(!on('bus-1', { tier: 'peak' }), `${theme}: a part-time street is not also drawn solid`);
    const pt = layers.find((l) => l.id === 'bus-part-time-1');
    assert.deepEqual(pt.paint['line-dasharray'], [4, 3]);
    assert.equal(evaluate(pt.paint['line-color'], { props: { cls: 'c60', tier: 'peak' }, state: { bus: '', rail: '' } }), busInk(theme, 1).c15, `${theme}: part-time ink is the mid bus ink, not the quiet hairline`);
    // Frequent at the overview: solid saturated ink, no pale wash band (#350).
    const bus1 = evaluate(layers.find((l) => l.id === 'bus-1').paint['line-color'], { props: { cls: 'c5' }, state: { bus: '', rail: '' } });
    assert.equal(bus1, busInk(theme, 1).c5, `${theme}: sheet 1 frequent streets are solid ink`);
    const bus2 = evaluate(layers.find((l) => l.id === 'bus-2').paint['line-color'], { props: { cls: 'c5' }, state: { bus: '', rail: '' } });
    assert.notEqual(bus2, busInk(theme, 2).c5, `${theme}: sheet 2 keeps its wash band`);
  }
});

test('#349/#350 gate: the z11 drawing keeps the overview (no band), and a quiet airport bus is mid ink and wide, not a hairline', async () => {
  const { sheetStyle, busInk, airportInk, expressInk } = await import('../public/js/sheets/style.js');
  const { evaluate } = await import('../public/js/evaluate.js');
  const st = { bus: '', rail: '' };
  for (const theme of ['light', 'dark']) {
    const layers = sheetStyle(theme, [], [], { continuous: true }).layers;
    const id = (name, n) => layers.find((l) => l.id === `${name}-${n}`);
    for (const n of [1, 1.5]) {
      assert.equal(evaluate(id('bus', n).paint['line-color'], { props: { cls: 'c5' }, state: st }), busInk(theme, n).c5, `${theme}: drawing ${n} frequent street is solid ink`);
      const ab = { props: { cls: 'c30', airport: true }, state: st };
      assert.equal(evaluate(id('bus', n).paint['line-color'], ab), airportInk(theme, n).c15, `${theme}: drawing ${n} quiet airport bus takes the mid ink`);
      assert.ok(evaluate(id('bus', n).paint['line-width'], { ...ab, zoom: 10 }) >= 1.6, `${theme}: drawing ${n} airport bus is wider than a hairline`);
      const ex = { props: { cls: 'c30', express: true }, state: st };
      assert.equal(evaluate(id('bus', n).paint['line-color'], ex), expressInk(theme, n).c15, `${theme}: drawing ${n} quiet express takes the mid ink`);
      assert.ok(evaluate(id('bus', n).paint['line-width'], { ...ex, zoom: 10 }) >= 1.6, `${theme}: drawing ${n} express is wider than a hairline`);
      const pair = { props: { cls: 'c60', acls: 'c30', airport: true }, state: st, zoom: 10 };
      assert.ok(evaluate(id('pair-air', n).paint['line-width'], pair) >= 1.6, `${theme}: drawing ${n} quiet airport bus beside the express is wider than a hairline`);
      assert.equal(evaluate(id('pair-air', n).paint['line-color'], pair), airportInk(theme, n).c15, `${theme}: drawing ${n} paired airport bus takes the mid ink`);
    }
    assert.notEqual(evaluate(id('bus', 2).paint['line-color'], { props: { cls: 'c5' }, state: st }), busInk(theme, 2).c5, `${theme}: z12 keeps the band`);
  }
});

test('#349/#82 scope: part-time streets are dashed/dotted at every drawing (incl. sheet 4, z16), and never also drawn solid', async () => {
  // P1: the snapped part-time geometry in the tiles is already correct, so no
  // geometry changes here. P5: the defect was readability — at street zooms a
  // part-time street drew solid in the same ink/width as an all-day one.
  const { sheetStyle } = await import('../public/js/sheets/style.js');
  const { evaluate } = await import('../public/js/evaluate.js');
  const st = { bus: '', rail: '' };
  for (const theme of ['light', 'dark']) {
    const layers = sheetStyle(theme, [], [], { continuous: true }).layers;
    for (const n of [0, 1, 1.5, 2, 3, 4]) {
      for (const name of ['bus-part-time', 'bus-limited', 'bus-part-time-rim']) {
        assert.ok(layers.some((l) => l.id === `${name}-${n}`), `${theme}: ${name}-${n} exists at drawing ${n}`);
      }
      const id = (name) => layers.find((l) => l.id === `${name}-${n}`);
      const peak = { props: { kind: 'bus', cls: 'c60', tier: 'peak' }, state: st };
      const few = { props: { kind: 'bus', cls: 'c60', tier: 'limited' }, state: st };
      assert.ok(evaluate(id('bus-part-time').filter, peak) && !evaluate(id('bus-part-time').filter, few), `${theme}: drawing ${n} rush hours dashed, few trips not`);
      assert.ok(evaluate(id('bus-limited').filter, few) && !evaluate(id('bus-limited').filter, peak), `${theme}: drawing ${n} a few trips dotted, rush hours not`);
      // The dash must not sit on a solid copy of itself: even when the snapped
      // excursion shares an all-day street, this feature itself is excluded
      // from the solid layer, so the gaps read as ground.
      assert.ok(!evaluate(id('bus').filter, peak) && !evaluate(id('bus').filter, few), `${theme}: drawing ${n} part-time street is not also drawn solid`);
      assert.ok(evaluate(id('bus').filter, { props: { kind: 'bus', cls: 'c60' }, state: st }), `${theme}: drawing ${n} all-day street stays solid`);
    }
    // The express redraw over rail (sheet 2+) likewise never redraws a part-time street solid.
    const over = layers.find((l) => l.id === 'bus-over-4');
    assert.ok(over && !evaluate(over.filter, { props: { kind: 'bus', cls: 'c30', express: true, tier: 'peak' }, state: st }), `${theme}: bus-over-4 excludes part-time`);
  }
});

test('unslivered carries a dropped side route only over the stretch it ran beside the kept street (#451)', () => {
  // A slim strip 6 px wide along Broadway: the east side (route SIDE, y 20..180) is
  // the side not drawn, beside the middle of Broadway (route TRUNK, y 0..200, in
  // three pieces at the rung junctions). SIDE ran beside TRUNK only over that
  // middle stretch, so it must be carried there and nowhere else on Broadway.
  const st = (routes, cls, path) => ({ routes, n: routes.split(' ').length, cls, path });
  const out = unslivered([
    st('TRUNK', 'c15', [[0, 0], [0, 20]]),
    st('TRUNK', 'c15', [[0, 20], [0, 180]]),
    st('TRUNK', 'c15', [[0, 180], [0, 200]]),
    st('RUNG', 'c15', [[0, 20], [6, 20]]),
    st('SIDE', 'c60', [[6, 20], [6, 180]]),
    st('RUNG', 'c15', [[6, 180], [0, 180]]),
    st('NEXT', 'c30', [[0, 200], [0, 210]]),
    st('SEXT', 'c30', [[6, 20], [16, 20]]),
    st('NEXT', 'c30', [[6, 180], [16, 180]]),
  ], 1000, 8, 2);
  const onBroadway = out.filter((o) => o.path.every((pt) => pt[0] === 0));
  assert.ok(onBroadway.length, 'Broadway is still drawn');
  const withSide = onBroadway.filter((o) => o.routes.split(' ').includes('SIDE'));
  assert.ok(withSide.length, 'SIDE still carried where it ran beside Broadway');
  assert.ok(withSide.every((o) => o.path.every((pt) => pt[1] >= 10 && pt[1] <= 190)), `SIDE drawn on Broadway beyond where it ran: ${withSide.map((o) => o.routes + '@' + o.path.map((p) => p[1]).join('-')).join(',')}`);
  assert.ok(onBroadway.some((o) => !o.routes.split(' ').includes('SIDE')), 'Broadway ends keep their own routes alone');
});

test('a merged strip does not carry a guided route that never ran beside it', () => {
  // The east side of a slim strip carries FAR as well as SIDE (FAR came onto it from
  // an earlier merge). FAR's own RTD guide runs 50 px away, never beside the kept
  // side, so the kept street must not take it; SIDE's guide runs beside it.
  const st = (routes, cls, path) => ({ routes, n: routes.split(' ').length, cls, path });
  const guides = new Map([['SIDE', [[[0, 2], [200, 2]]]], ['FAR', [[[0, 50], [200, 50]]]]]);
  const out = unslivered([
    st('TRUNK', 'c15', [[0, 0], [200, 0]]),
    st('SIDE FAR', 'c60', [[0, 3], [200, 3]]),
    st('SIDE FAR', 'c60', [[0, 0], [0, 3]]),
    st('SIDE FAR', 'c60', [[200, 0], [200, 3]]),
    st('TRUNK', 'c15', [[0, 0], [-20, 0]]),
    st('TRUNK', 'c15', [[200, 0], [220, 0]]),
  ], 1000, 5, 1, 10, guides);
  const kept = out.filter((o) => o.routes.includes('TRUNK') && Math.min(...o.path.map((p) => p[0])) <= 20 && Math.max(...o.path.map((p) => p[0])) >= 180);
  assert.ok(kept.length, 'the strip is drawn');
  assert.ok(kept.every((o) => o.routes.includes('SIDE')), 'SIDE is carried where its guide ran beside it');
  assert.ok(kept.every((o) => !o.routes.includes('FAR')), `FAR was carried onto a street it never ran beside: ${kept.map((o) => o.routes).join(',')}`);
});

test('unslivered slices every split piece from the original street, so later pieces survive (#629 review)', () => {
  // SIDE runs beside the middle piece of Broadway, bowed east in the middle so it
  // leaves a stretch of Broadway uncovered, and comes back: that piece splits three
  // ways - covered, bare, covered. Slicing the later pieces from the first
  // (shortened) piece would make them zero-length and lose them. With snap -2 the
  // covered stretch is within slim+snap=6 px of Broadway, so the bow's apex at x=7
  // is uncovered there, while a ladder ring gets no bulge tolerance and the apex must
  // stay within slim=8 px of the kept street or `apart` rejects the whole ring.
  const st = (routes, cls, path) => ({ routes, n: routes.split(' ').length, cls, path });
  const out = unslivered([
    st('TRUNK', 'c15', [[0, 0], [0, 20]]),
    st('TRUNK', 'c15', [[0, 20], [0, 180]]),
    st('TRUNK', 'c15', [[0, 180], [0, 200]]),
    st('RUNG', 'c15', [[0, 20], [6, 20]]),
    st('SIDE', 'c60', [[6, 20], [6, 86], [7, 100], [6, 114], [6, 180]]),
    st('RUNG', 'c15', [[6, 180], [0, 180]]),
    st('NEXT', 'c30', [[0, 200], [0, 210]]),
    st('SEXT', 'c30', [[6, 20], [16, 20]]),
    st('NEXT', 'c30', [[6, 180], [16, 180]]),
  ], 1000, 8, -2);
  const mid = out.filter((o) => o.path.every((pt) => pt[0] === 0) && o.path.some((pt) => pt[1] > 20) && o.path.some((pt) => pt[1] < 180));
  assert.ok(mid.some((o) => o.routes.split(' ').includes('SIDE') && o.path.some((pt) => pt[1] < 90)), `first covered stretch carried: ${mid.map((o) => o.routes + '@' + o.path.map((p) => p[1]).join('-')).join(',')}`);
  assert.ok(mid.some((o) => o.routes.split(' ').includes('SIDE') && o.path.some((pt) => pt[1] > 110)), 'second covered stretch (after the bare middle) is still drawn');
  assert.ok(mid.some((o) => !o.routes.split(' ').includes('SIDE') && o.path.some((pt) => pt[1] > 90) && o.path.some((pt) => pt[1] < 130)), 'the bare middle piece between them is still drawn');
});

test('written sheets carry no internal nameOptions', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'sheets-options-'));
  try {
    const fc = (features) => ({ type: 'FeatureCollection', features });
    const put = (name, features) => writeFileSync(path.join(dir, name), JSON.stringify(fc(features)));
    put('routes.geojson', [line({ mode: 'rail', route: 'A', color: '#57C1E9', slot: 0 }, [at(-200, 0), at(200, 0)])]);
    put('stations.geojson', [point({ id: 1, name: 'Mill', served: true, lines: 'A' }, at(0, 0))]);
    put('streets.geojson', []);
    put('stops.geojson', []);
    await writeSheets(dir);
    const written = readdirSync(dir).filter((f) => /^sheet-\d/.test(f) && !f.includes('routes'));
    assert.ok(written.length >= 5, `${written.length} sheets written`);
    for (const f of written) {
      const drawn = JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
      assert.equal('nameOptions' in drawn, false, `${f} must not ship the internal nameOptions`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
