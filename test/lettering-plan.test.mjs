// One lettering plan (#234): the build writes every label once, the checks read it, and
// one record holds the room each label takes. The rule tests use small drawings shaped
// like the sheets' own; the last test builds the plan from the built map in public/data
// and plants faults in it, as the recall fixtures do. Without built data it skips loudly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { boxesOverlap, carryFaults, chooseLabelSides, chooseNameSides, corners, droppedLabels, letteringPlan, overlapFaults, planFaults, planReport, Room, sideFaults } from '../scripts/lib/lettering-plan.mjs';
import { SHEETS, toLonLat, toPx } from '../scripts/lib/sheets.mjs';

const DATA = fileURLToPath(new URL('../public/data/', import.meta.url));
const HAVE_DATA = ['0', '1', '2', '3', '4'].every((n) => existsSync(`${DATA}sheet-${n}.geojson`));
const NO_DATA = HAVE_DATA ? false : 'BUILT DATA MISSING: public/data/sheet-*.geojson is not here; run "node scripts/sheets.mjs" to run the plan tests';
const realDrawings = () => SHEETS.map(({ id, zoom }) => ({
  id, zoom, features: JSON.parse(readFileSync(`${DATA}sheet-${id}.geojson`, 'utf8')).features,
}));
let carriedReal;
const realCarriedPlan = () => (carriedReal ??= letteringPlan(realDrawings(), { carry: true }));

// A point on a drawing, `x` and `y` pixels from the middle of the sheets' area.
const at = (x, y, zoom) => toLonLat([toPx([-105, 39.75], zoom)[0] + x, toPx([-105, 39.75], zoom)[1] + y], zoom);
const point = (properties, coordinates) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates } });
const lineString = (properties, coordinates) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } });

// A station's name as drawSheet writes it: the bar's middle, and the ink box it measured
// relative to that middle. `box` is [x0, y0, x1, y1].
const name = (id, nid, text, [x, y], box = [-40, -12, 40, 12]) => point({
  kind: 'station', shape: 'name', id, nid, name: text, text, lines: 'A', anchor: 'left', offset: [1, 0], justify: 'left', bx: box.join(','),
}, at(x, y, 12));
// A route list on a street running east, as `bus-label` writes it.
const list = ([x, y], [x2, y2], label, routes, extra = {}) => lineString({
  kind: 'bus-label', cls: 'c15', label, n: 0, routes, ...extra,
}, [at(x, y, 12), at(x2, y2, 12)]);

const drawing = (id, zoom, features) => ({ id, zoom, features });
const sheets = (features12, features14) => [drawing(2, 12, features12), drawing(3, 14, features14)];

test('a station name on two drawings is one label with a stop on each, in zoom order', () => {
  const plan = letteringPlan(sheets([name(7, '0.0', 'Union Station', [0, 0])], [name(7, '0.0', 'Union Station', [0, 0])]));
  const one = plan.labels.filter((l) => l.kind === 'station-name');
  assert.equal(one.length, 1);
  assert.deepEqual(one[0].stops.map((s) => s.zoom), [12, 14]);
  assert.equal(one[0].from, 12);
  assert.equal(one[0].to, 14);
  assert.equal(planFaults(plan).length, 0);
});

test('a hall name drawn from the zoom-13 drawing on is one label, not a second one at 14 (#578)', () => {
  const hallName = (text) => point({ kind: 'hall-label', text, r: 6 }, at(0, 0, 13));
  const plan = letteringPlan([
    drawing(2.5, 13, [hallName('Wade Blank Civic Center')]),
    drawing(3, 14, [hallName('Wade Blank Civic Center')]),
    drawing(4, 16, [hallName('Wade Blank Civic Center')]),
  ], { carry: true });
  const one = plan.labels.filter((l) => l.kind === 'hall-label');
  assert.equal(one.length, 1, 'one label for the hall, carried');
  assert.deepEqual(one[0].stops.map((s) => s.zoom), [13, 14, 16]);
  assert.equal(planFaults(plan).length, 0);
});

test('an intermediate drawing measures station symbols and route lists', () => {
  const symbol = point({ kind: 'station', shape: 'bar', id: 7, angle: 90, markOffset: [2, 0] }, at(0, 0, 13));
  const routeStack = point({ kind: 'bus-stack', cls: 'c15', label: '0,\n1', angle: 0 }, at(0, 200, 13));
  const plan = letteringPlan([drawing(2.5, 13, [
    symbol, name(7, '0.0', 'Depot', [0, 0]), list([-100, 60], [100, 60], '0, 1', '0 1'), routeStack,
  ])]);
  assert.equal(plan.labels.length, 3);
  for (const label of plan.labels) {
    const [stop] = label.stops;
    assert.equal(stop.zoom, 13);
    assert.ok([...stop.at, ...stop.room, stop.size].every(Number.isFinite));
  }
});

test('the same drawing always makes the same plan', () => {
  const drawings = () => sheets([name(7, '0.0', 'Union Station', [0, 0]), list([-100, 20], [100, 20], '0, 1', '0 1')], [name(7, '0.0', 'Union Station', [0, 0])]);
  assert.deepEqual(letteringPlan(drawings()), letteringPlan(drawings()));
});

test('a name that goes and comes back is a new label with a parent, and the check counts it', () => {
  const plan = letteringPlan([
    drawing(2, 12, [name(7, '0.0', 'Union Station', [0, 0])]),
    drawing(3, 14, []),
    drawing(4, 16, [name(7, '0.0', 'Union Station', [0, 0])]),
  ]);
  const names = plan.labels.filter((l) => l.kind === 'station-name');
  assert.equal(names.length, 2);
  assert.equal(names[1].parent, names[0].id);
  const faults = carryFaults(plan);
  assert.ok(faults.some((f) => f.kind === 'gave-way' && f.id === names[0].id), 'the gap is reported');
});

test('a recorded reason silences the check', () => {
  const plan = letteringPlan([drawing(2, 12, [name(7, '0.0', 'Depot', [0, 0])]), drawing(3, 14, [])]);
  plan.labels[0].why = 'handover: the junction is named here from 14';
  assert.equal(carryFaults(plan).filter((f) => f.kind === 'gave-way').length, 1, 'a reason alone is not a successor');
  const child = { ...plan.labels[0], id: 'junction#2', parent: plan.labels[0].id, from: 14, to: 14, stops: [{ ...plan.labels[0].stops[0], zoom: 14, why: plan.labels[0].why }] };
  plan.labels.push(child);
  assert.equal(carryFaults(plan).filter((f) => f.kind === 'gave-way').length, 0, 'a successor that records the handover is');
  // One that only comes back later leaves the label missing at the drawing between.
  const late = { ...child, from: 16, to: 16 };
  plan.drawings.push({ id: 4, zoom: 16, labels: 0 });
  plan.labels.splice(plan.labels.indexOf(child), 1, late);
  assert.equal(carryFaults(plan).filter((f) => f.kind === 'gave-way' && f.id === plan.labels[0].id).length, 1, 'a successor two drawings later is not a handover');
});

test('a label that moves more than 2 px at the next drawing is a fault', () => {
  const plan = letteringPlan(sheets([name(7, '0.0', 'Union Station', [0, 0])], [name(7, '0.0', 'Union Station', [6, 0])]));
  assert.equal(plan.labels[0].stops[1].moved, 24, '6 px at 12 is 24 px at 14');
  assert.ok(carryFaults(plan).some((f) => f.kind === 'moved' && f.px === 24));
});

test('a route list carries to the nearest copy of the same list, and its move is measured', () => {
  const plan = letteringPlan(sheets(
    [list([-100, 20], [100, 20], '0, 1', '0 1'), list([-100, 200], [100, 200], '0, 1', '0 1')],
    [list([-100, 21], [100, 21], '0, 1', '0 1'), list([-100, 200], [100, 200], '0, 1', '0 1')],
  ));
  const lists = plan.labels.filter((l) => l.kind === 'route-list');
  assert.equal(lists.length, 2, 'two lists on each drawing, each carried');
  assert.equal(lists[0].stops.length, 2);
  assert.equal(lists[1].stops.length, 2);
});

test('two labels whose ink overlaps are reported, and separated ones are not', () => {
  const a = { x: 0, y: 0, w: 100, h: 20, angle: 0 };
  assert.equal(boxesOverlap(a, { x: 60, y: 0, w: 100, h: 20, angle: 0 }), true);
  assert.equal(boxesOverlap(a, { x: 101, y: 0, w: 100, h: 20, angle: 0 }), false, 'touching edges do not overlap');
  // A long box turned across a short one overlaps; the same two side by side do not.
  assert.equal(boxesOverlap(a, { x: 0, y: 8, w: 20, h: 100, angle: Math.PI / 2 }), true);
  assert.equal(boxesOverlap(a, { x: 0, y: 60, w: 20, h: 100, angle: Math.PI / 2 }), false);
  assert.equal(corners(a).length, 4);
});

test('the Room record answers what is already taken, and forgets nothing it took', () => {
  const room = new Room();
  assert.deepEqual(room.take({ x: 0, y: 0, w: 20, h: 10, angle: 0 }, { id: 'a' }), []);
  assert.deepEqual(room.hits({ x: 5, y: 0, w: 20, h: 10, angle: 0 }).map((o) => o.id), ['a']);
  assert.deepEqual(room.hits({ x: 500, y: 0, w: 20, h: 10, angle: 0 }), []);
  // A second box that overlaps the first is told so when it is taken.
  assert.deepEqual(room.take({ x: 10, y: 0, w: 20, h: 10, angle: 0 }, { id: 'b' }).map((o) => o.id), ['a']);
});

test('a planted overlap on a drawing is found, and the same two labels apart are not', () => {
  const plan = letteringPlan(sheets([], [name(7, '0.0', 'Union Station', [0, 0]), name(8, '1.0', 'Civic Center', [-300, 0])]));
  assert.equal(overlapFaults(plan).length, 0);
  plan.labels.find((l) => l.key === 'station-name:8:0').stops[0].at = plan.labels.find((l) => l.key === 'station-name:7:0').stops[0].at;
  const faults = overlapFaults(plan);
  assert.equal(faults.length, 1);
  assert.deepEqual(new Set([faults[0].a, faults[0].b]), new Set(['station-name:7:0#1', 'station-name:8:0#1']));
});

test('a name and its own row of letters do not count as an overlap', () => {
  const features = [name(7, '0.0', 'Union Station', [0, 0]), point({ kind: 'letter', small: true, route: 'A', nid: '0.0', color: '#f00', ink: '#000' }, at(0, 9, 12))];
  const plan = letteringPlan([drawing(2, 12, features)]);
  assert.equal(plan.labels.filter((l) => l.kind === 'station-letter')[0].partOf, 'station-name:7:0');
  assert.equal(overlapFaults(plan).length, 0);
});

test('the plan built from the real map is whole and every kind of lettering is in it', { skip: NO_DATA }, () => {
  const drawings = [0, 1, 2, 3, 4].map((id) => ({ id, zoom: [8.75, 10, 12, 14, 16][id], features: JSON.parse(readFileSync(`${DATA}sheet-${id}.geojson`, 'utf8')).features }));
  const plan = letteringPlan(drawings);
  assert.equal(planFaults(plan).length, 0);
  assert.ok(plan.labels.length > 7000, `the five drawings hold ${plan.labels.length} labels`);
  const kinds = new Set(plan.labels.map((l) => l.kind));
  for (const kind of ['station-name', 'station-letter', 'line-letter', 'route-list']) assert.ok(kinds.has(kind), `${kind} is in the plan`);
  // Most stations named at 12 are named at 14 too, and the plan says so with one label.
  const carried = plan.labels.filter((l) => l.kind === 'station-name' && l.stops.some((s) => s.zoom === 12) && l.stops.some((s) => s.zoom === 14));
  assert.ok(carried.length > 50, `${carried.length} station names run from 12 to 14 as one label`);
  const report = planReport(plan);
  assert.equal(report.stops, plan.labels.reduce((n, l) => n + l.stops.length, 0));
});

test('a station name follows its own bar across drawings, with the move recorded', () => {
  const plan = letteringPlan(sheets([name(7, '0.0', 'Union Station', [0, 0])], [name(7, '0.0', 'Union Station', [6, 0])]), { carry: true });
  const label = plan.labels.find((l) => l.kind === 'station-name');
  assert.equal(label.stops.length, 2);
  assert.equal(label.stops[1].moved, 24);
  assert.equal(label.stops[1].carried, undefined, 'it is placed fresh at its bar, not frozen on the wider ground');
  assert.match(label.stops[1].why, /tracks its station's bar/);
  assert.equal(carryFaults(plan).length, 0);
});

test('one side is chosen for a station name from every drawing it appears on', () => {
  const drawingWith = (zoom, options) => ({
    zoom,
    names: [{ key: '7 0', options: options.map(([anchor, hits, railHits, dist]) => ({ anchor, hits, railHits, dist, score: 0 })) }],
  });
  const drawings = [drawingWith(12, [['left', 0, 0, 20], ['right', 0, 0, 10]]), drawingWith(14, [['left', 0, 0, 18], ['right', 1, 0, 8]])];
  const sides = chooseNameSides(drawings);
  assert.equal(sides.get('7 0'), 'left', 'the clear side across both drawings wins over the closer one clear on only one');
});

test('route lists and street names choose one side from every drawing they appear on', () => {
  const opt = (kind, text, mid, side, feasible) => ({ kind, text, mid, side, feasible });
  // The same list at the same ground place on both drawings (mids are each drawing's
  // own pixels, so zoom 14's are four times zoom 12's for the same place).
  const drawings = [
    { zoom: 12, labels: [opt('route-list', '1, 20', [100, 100], 1, [1, -1]), opt('street-name', 'Test St', [300, 100], 1, [1, -1])] },
    { zoom: 14, labels: [opt('route-list', '1,\n20', [400, 400], -1, [-1]), opt('street-name', 'Test St', [1200, 400], -1, [1, -1])] },
  ];
  const entries = chooseLabelSides(drawings);
  const lists = entries.filter((e) => e.kind === 'route-list');
  assert.equal(lists.length, 2, 'the list is linked across the drawings despite its rows');
  assert.ok(lists.every((e) => e.side === -1), 'below, the only side the closer drawing can set, is chosen for the whole life');
  assert.deepEqual(lists[0].at, [100, 100], 'entries sit in reference-zoom pixels');
  const streets = entries.filter((e) => e.kind === 'street-name');
  assert.ok(streets.every((e) => e.side === 1), 'with both sides clear everywhere, above wins the tie');
  // A copy too far from the last drawing's is its own lineage, with its own choice.
  const far = chooseLabelSides([
    { zoom: 12, labels: [opt('route-list', '1', [0, 0], 1, [1])] },
    { zoom: 14, labels: [opt('route-list', '1', [4000, 0], -1, [-1])] },
  ]);
  assert.deepEqual(far.map((e) => e.side), [1, -1], 'distant copies do not force one side on each other');
});

test('a route list records its side, and a side change without its reason is caught', () => {
  const plan = letteringPlan(sheets([list([-100, 0], [100, 0], '1, 20', '1 20'), list([-100, 200], [100, 200], '37', '37', { side: -1 })], [list([-100, 0], [100, 0], '1, 20', '1 20')]), { carry: true });
  const above = plan.labels.find((l) => l.kind === 'route-list' && l.text === '1, 20');
  assert.ok(above.stops.every((s) => s.side === 'above'), 'a list with no side property sits above its street');
  const below = plan.labels.find((l) => l.kind === 'route-list' && l.text === '37');
  assert.ok(below.stops.every((s) => s.side === 'below'), 'a list set below its street records below');
  assert.equal(sideFaults(plan).length, 0);
  above.stops[above.stops.length - 1].side = 'below';
  assert.deepEqual(sideFaults(plan), [{ kind: 'side', id: above.id, zoom: 14, from: 'above', to: 'below' }], 'an unexplained list side change is caught');
  above.stops[above.stops.length - 1].sideWhy = 'the side chosen across zooms (above) is not clear here; placed below';
  assert.equal(sideFaults(plan).length, 0, 'with its reason recorded, the change is no fault');
});

test('a chosen side that cannot be set on one drawing is reported with its own reason', () => {
  const first = name(7, '0.0', 'Union Station', [0, 0]);
  const second = name(7, '0.0', 'Union Station', [0, 0]);
  first.properties.side = 'left';
  second.properties.side = 'right';
  const plan = letteringPlan(sheets([first], [second]), { carry: true });
  const label = plan.labels.find((l) => l.kind === 'station-name');
  assert.equal(label.stops[1].side, 'right');
  // No drawing named a chosen side here, so the reason must not invent one from the
  // previous stop: it records only the change itself.
  assert.match(label.stops[1].sideWhy, /the side changes from left at zoom 14; placed right/);
  assert.doesNotMatch(label.stops[1].sideWhy, /chosen across zooms/, 'the previous side is not called the chosen side without evidence');
  assert.equal(sideFaults(plan).length, 0, 'the build records the reason itself');
  delete label.stops[1].sideWhy;
  assert.deepEqual(sideFaults(plan), [{ kind: 'side', id: label.id, zoom: 14, from: 'left', to: 'right' }], 'a plan without the reason is caught');
});

test('a shortened station name at the same place and side carries the wording reason', () => {
  const plan = letteringPlan(sheets([name(7, '0.0', 'Union Station', [0, 0])], [name(7, '0.0', 'Union', [0, 0])]), { carry: true });
  const label = plan.labels.find((l) => l.kind === 'station-name');
  assert.equal(label.stops.length, 2);
  assert.equal(label.stops[1].text, 'Union');
  assert.match(label.stops[1].why, /handover: the closer drawing changes the wording at zoom 14/, 'the fresh-take branch records the shorter wording, as the held branch does');
  assert.equal(carryFaults(plan).length, 0, 'a shorter name with its reason is not a fault');
});

test('returning to the chosen side names that side, not the deviation before it', () => {
  const named = (side, sideWhy) => {
    const f = name(7, '0.0', 'Union Station', [0, 0]);
    if (side) f.properties.side = side;
    if (sideWhy) f.properties.sideWhy = sideWhy;
    return f;
  };
  const plan = letteringPlan([
    drawing(2, 12, [named('left')]),
    drawing(3, 14, [named('right', 'the side chosen across zooms (left) is not clear here; placed right')]),
    drawing(4, 16, [named('left')]),
  ], { carry: true });
  const label = plan.labels.find((l) => l.kind === 'station-name');
  assert.deepEqual(label.stops.map((s) => s.side), ['left', 'right', 'left']);
  assert.match(label.stops[1].sideWhy, /chosen across zooms \(left\)/, 'the drawing\'s own reason is kept');
  assert.match(label.stops[2].sideWhy, /returns to the side chosen across zooms \(left\)/, 'the return names the chosen side the drawing recorded');
  assert.doesNotMatch(label.stops[2].sideWhy, /chosen across zooms \(right\)/, 'the deviation is not renamed the chosen side');
  assert.equal(sideFaults(plan).length, 0);
});

test('a held station name does not inherit the previous stop\'s side reason', () => {
  const f = name(7, '0.0', 'Union Station', [0, 0]);
  f.properties.side = 'right';
  f.properties.sideWhy = 'the side chosen across zooms (left) is not clear here; placed right';
  const plan = letteringPlan(sheets([f], []), { carry: true });
  const label = plan.labels.find((l) => l.kind === 'station-name');
  assert.deepEqual(label.stops.map((s) => s.zoom), [12, 14]);
  assert.equal(label.stops[1].carried, true);
  assert.equal(label.stops[1].side, 'right');
  assert.equal(label.stops[1].sideWhy, undefined, 'a held stop carries no reason written for the previous zoom');
  assert.equal(sideFaults(plan).length, 0);
});

test('a repeated label that loses its copy hands over to the same label on the next drawing', () => {
  const letter = (x, zoom) => point({ kind: 'letter', route: 'A', color: '#f00', ink: '#000' }, at(x, 0, zoom));
  const plan = letteringPlan([
    drawing(2, 12, [letter(0, 12), letter(500, 12)]),
    drawing(3, 14, [name(9, '9.0', 'Depot', [0, 0]), letter(200, 14), letter(500, 14)]),
  ], { carry: true });
  const letters = plan.labels.filter((l) => l.kind === 'line-letter');
  const old = letters.find((l) => l.stops[0].zoom === 12 && l.to === 12);
  assert.ok(old, 'the copy at the reported place ends when the station name takes its room');
  const next = letters.find((l) => l.parent === old.id);
  assert.ok(next, 'the nearest copy on the next drawing takes over');
  assert.match(next.stops[0].why, /another copy.*continues at zoom 14/);
  assert.equal(carryFaults(plan).length, 0);
});

test('a returning interval does not hide a repeated label\'s handover on the next drawing', () => {
  const letter = (x, zoom) => point({ kind: 'letter', route: 'A', color: '#f00', ink: '#000' }, at(x, 0, zoom));
  const plan = letteringPlan([
    drawing(2, 12, [letter(0, 12), letter(500, 12)]),
    drawing(3, 14, [name(9, '9.0', 'Depot', [0, 0]), letter(0, 14), letter(200, 14), letter(500, 14)]),
    drawing(4, 16, [name(9, '9.0', 'Depot', [300, 0]), letter(0, 16), letter(500, 16)]),
  ], { carry: true });
  const letters = plan.labels.filter((l) => l.kind === 'line-letter');
  const old = letters.find((l) => l.stops[0].zoom === 12 && l.to === 12);
  assert.ok(old, 'the copy at the reported place ends when the station name takes its room');
  assert.ok(letters.some((l) => l.parent === old.id && l.from === 16), 'the copy comes back at 16 as a later interval');
  const next = letters.find((l) => l.parent === old.id && l.from === 14);
  assert.ok(next, 'the nearer copy on the next drawing still takes the handover');
  assert.match(next.stops[0].why, /another copy.*continues at zoom 14/);
  assert.match(old.why, /^handover: another copy/);
  assert.equal(carryFaults(plan).length, 0);
});

test('repeat copies are matched together, so the first ending copy cannot steal the only reachable successor', () => {
  // Distances at zoom 14: A1-B1 150, A1-B2 290, A2-B1 250, A2-B2 690 (out of reach).
  // Greedy in label order gives A1 its nearest, B1, and leaves A2 with no successor
  // although A1-B2 + A2-B1 is fault-free. The list helper's numbers are zoom-12 pixels,
  // so zoom-14 centres are four times them.
  const copy = (centre12) => list([centre12 - 100, 0], [centre12 + 100, 0], '0, 1', '0 1');
  // Station names on the old copies' ground at 14 end them (a held copy in clear
  // room would simply be retained); the new copies stand clear of the names.
  const plan = letteringPlan([
    drawing(2, 12, [copy(0), copy(100)]),
    drawing(3, 14, [name(7, '0.0', 'Blocker', [0, -6]), name(8, '1.0', 'Blocker', [100, -6]), copy(37.5), copy(-72.5)]),
  ], { carry: true });
  const xAt14 = (stop) => toPx(stop.at, 14)[0] - toPx([-105, 39.75], 14)[0];
  const ends = plan.labels.filter((l) => l.kind === 'route-list' && l.to === 12).sort((a, b) => xAt14(a.stops.at(-1)) - xAt14(b.stops.at(-1)));
  const starts = plan.labels.filter((l) => l.kind === 'route-list' && l.from === 14);
  assert.equal(ends.length, 2, 'both copies end at 12');
  assert.equal(starts.length, 2, 'both copies start at 14');
  const [a1, a2] = ends;
  const d = (l, c) => Math.abs(xAt14(l.stops.at(-1)) - xAt14(c.stops[0]));
  const near = (v, want) => assert.ok(Math.abs(v - want) < 2, `${v.toFixed(1)} px is ${want} px`);
  const childOf = (l) => starts.find((c) => c.parent === l.id);
  assert.ok(childOf(a1) && childOf(a2), 'each ending copy hands over to a successor');
  assert.ok(xAt14(childOf(a1).stops[0]) < xAt14(childOf(a2).stops[0]), 'A1 takes the farther copy, leaving B1 for A2');
  near(d(a1, childOf(a1)), 290);
  near(d(a2, childOf(a2)), 250);
  assert.equal(carryFaults(plan).length, 0, 'no spurious gave-way fault');
});

test('a label missing from the fresh drawing stays while its old room is clear', () => {
  const plan = letteringPlan(sheets([name(7, '0.0', 'Union Station', [0, 0])], []), { carry: true });
  const label = plan.labels.find((l) => l.kind === 'station-name');
  assert.deepEqual(label.stops.map((s) => s.zoom), [12, 14]);
  assert.equal(label.stops[1].carried, true);
  assert.equal(label.stops[1].retained, true);
  assert.equal(label.stops[1].size, 13, 'the zoom-14 size comes from SIZES, not a fitted median');
  assert.equal(label.stops[1].moved, 0);
  assert.deepEqual(planReport(plan).transitions, [{ from: 12, to: 14, before: 1, after: 1, carried: 1, retained: 1, moved: 0, handovers: 0, gaveWay: 0, added: 0 }]);
  assert.equal(carryFaults(plan).length, 0);
});

test('a new higher-rank label makes a carried list move to its fresh place with a reason', () => {
  const plan = letteringPlan(sheets(
    [list([-100, 2], [100, 2], '0, 1', '0 1')],
    [name(7, '0.0', 'Union Station', [0, 0]), list([-100, 102], [100, 102], '0, 1', '0 1')],
  ), { carry: true });
  const listLabel = plan.labels.find((l) => l.kind === 'route-list');
  assert.equal(listLabel.stops.length, 2);
  assert.ok(listLabel.stops[1].moved > 2);
  assert.match(listLabel.stops[1].why, /no longer fits.*station-name/);
  assert.equal(plan.labels.find((l) => l.kind === 'station-name').stops[0].moved, 0);
  assert.equal(overlapFaults(plan).length, 0);
  assert.equal(carryFaults(plan).length, 0);
});

test('a carried label with nowhere fresh to go ends with a recorded fit reason', () => {
  const plan = letteringPlan(sheets(
    [list([-100, 2], [100, 2], '0, 1', '0 1')],
    [name(7, '0.0', 'Union Station', [0, 0])],
  ), { carry: true });
  const listLabel = plan.labels.find((l) => l.kind === 'route-list');
  assert.deepEqual(listLabel.stops.map((s) => s.zoom), [12]);
  assert.match(listLabel.why, /no longer fits/);
  assert.deepEqual(carryFaults(plan).map((f) => f.kind), ['gave-way'], 'the reason is recorded, but nothing took over');
});

test('the same copy beyond the fresh linker threshold continues instead of becoming a handover', () => {
  const plan = letteringPlan(sheets(
    [list([-100, 0], [100, 0], '0, 1', '0 1')],
    [list([-100, 10], [100, 10], '0, 1', '0 1')],
  ), { carry: true });
  const lists = plan.labels.filter((l) => l.kind === 'route-list');
  assert.equal(lists.length, 1);
  assert.deepEqual(lists[0].stops.map((s) => s.zoom), [12, 14]);
  assert.equal(lists[0].stops[1].carried, true);
  assert.equal(lists[0].stops[1].why, undefined);
  assert.equal(lists[0].stops[1].moved, 0);
});

test('a merged route list hands over to a nearby detailed list instead of duplicating it', () => {
  const plan = letteringPlan(sheets(
    [list([-100, 0], [100, 0], '0, 1', '0 1')],
    [list([-100, 2], [100, 2], '0', '0'), list([-100, 30], [100, 30], '1', '1')],
  ), { carry: true });
  const old = plan.labels.find((l) => l.kind === 'route-list' && l.text === '0, 1');
  assert.deepEqual(old.stops.map((s) => s.zoom), [12]);
  assert.match(old.why, /handover/);
  const child = plan.labels.find((l) => l.parent === old.id);
  assert.equal(child.text, '0');
  assert.match(child.stops[0].why, /handover/);
  assert.equal(carryFaults(plan).length, 0);
});

test('a handover list blocked by a list already placed slides along its street instead of vanishing', () => {
  const plan = letteringPlan(sheets(
    [list([-100, 0], [100, 0], '1', '1')],
    [list([-100, 0], [100, 0], '0', '0'), list([-100, 0], [100, 0], '1, 37', '1 37')],
  ), { carry: true });
  const old = plan.labels.find((l) => l.kind === 'route-list' && l.text === '1');
  const child = plan.labels.find((l) => l.parent === old.id);
  assert.ok(child, 'the detailed list takes over from the trunk');
  assert.equal(child.text, '1, 37');
  assert.match(child.stops[0].why, /handover: a more detailed route list replaces it at zoom 14/);
  assert.match(child.stops[0].why, /moved along its alignment to clear the overlap/, 'the blocked handover records its slide');
  assert.equal(carryFaults(plan).length, 0, 'the trunk has its successor and nothing is lost unexplained');
});

test('a handover reason belongs only to the stop where the handover happens', () => {
  const plan = letteringPlan([
    drawing(2, 12, [list([-100, 0], [100, 0], '0, 1', '0 1')]),
    drawing(3, 14, [list([-100, 2], [100, 2], '0', '0')]),
    drawing(4, 16, [list([-100, 2], [100, 2], '0', '0')]),
  ], { carry: true });
  const child = plan.labels.find((l) => l.kind === 'route-list' && l.text === '0');
  assert.match(child.stops[0].why, /handover/);
  assert.equal(child.stops[1].why, undefined);
  assert.equal(child.stops[1].carried, true);
});

test('a route list or street name retained on a fractional drawing keeps the interpolated size', () => {
  // A route list and a street name on the whole sheet, then gone from the closer
  // drawings. The fractional drawings (ids 2.5 and 3.5, zooms 13 and 15) have no
  // fresh stop, so the carry pass reads their size from the page's NUMBER_SIZE
  // table: interpolated between the neighbouring sheets, as the page's sample() does.
  const street = lineString({ kind: 'bus-street', cls: 'c15', label: 'Test Street', lines: '0' }, [at(-100, 100, 12), at(100, 100, 12)]);
  const plan = letteringPlan([
    drawing(2, 12, [list([-100, 0], [100, 0], '0, 1', '0 1'), street]),
    drawing(2.5, 13, []),
    drawing(3, 14, []),
    drawing(3.5, 15, []),
    drawing(4, 16, []),
  ], { carry: true });
  const carried = plan.labels.filter((l) => l.kind === 'route-list' || l.kind === 'street-name');
  assert.equal(carried.length, 2, 'one route list and one street name');
  for (const label of carried) {
    assert.deepEqual(label.stops.map((s) => s.zoom), [12, 13, 14, 15, 16], `${label.kind} is retained at every drawing`);
    for (const stop of label.stops) {
      assert.ok([...stop.room, stop.size].every(Number.isFinite), `${label.kind} at ${stop.zoom} has finite ink, not NaN`);
      assert.ok(stop.room[0] > 0 && stop.room[1] > 0, `${label.kind} at ${stop.zoom} has real room`);
    }
    // NUMBER_SIZE is { 2: 8.5, 3: 10, 4: 11.5 }; sample(NUMBER_SIZE, 2.5) is 9.25
    // and sample(NUMBER_SIZE, 3.5) is 10.75, each rounded to a tenth in the stop.
    assert.equal(label.stops.find((s) => s.zoom === 13).size, 9.3, `${label.kind} keeps the interpolated zoom-13 size`);
    assert.equal(label.stops.find((s) => s.zoom === 15).size, 10.8, `${label.kind} keeps the interpolated zoom-15 size`);
  }
  assert.equal(planFaults(plan).length, 0);
});

test('bus street names and both kinds of hall lettering enter the plan with measured ink', () => {
  const features = [
    lineString({ kind: 'bus-street', cls: 'c15', label: 'Test Street', lines: '0' }, [at(-100, 0, 12), at(100, 0, 12)]),
    lineString({ kind: 'hall-name', text: 'Bus concourse' }, [at(-100, 100, 12), at(100, 100, 12)]),
    point({ kind: 'hall-label', text: 'A Bus Station', r: 10 }, at(0, 200, 12)),
  ];
  const plan = letteringPlan([drawing(2, 12, features)], { carry: true });
  const street = plan.labels.find((l) => l.kind === 'street-name');
  assert.equal(street.text, 'Test Street');
  assert.ok(street.stops[0].room[0] > 0);
  assert.equal(plan.labels.find((l) => l.kind === 'hall-name').text, 'BUS CONCOURSE');
  assert.equal(plan.labels.find((l) => l.kind === 'hall-label').text, 'A Bus Station');
  assert.equal(planFaults(plan).length, 0);
});

test('the carried plan from the real map has no overlaps or unexplained changes', { skip: NO_DATA }, () => {
  const plan = realCarriedPlan();
  assert.equal(planFaults(plan).length, 0);
  assert.equal(overlapFaults(plan).length, 0);
  assert.equal(sideFaults(plan).length, 0, 'no station name changes side without its own recorded reason');
  // The six real no-successor faults found by the stricter rule are fixed by the
  // alignment fallback and pinned individually below; no new disappearance is allowed.
  const faults = carryFaults(plan);
  assert.equal(faults.length, 0, `${faults.length} labels change or go without a recorded handover`);
  assert.equal(droppedLabels(plan).filter((d) => d.why === null).length, 0, 'every drop records why');
  assert.ok(plan.labels.some((l) => l.kind === 'street-name' && l.stops.some((s) => s.carried)), 'real street names carry');
  // Whatever the real map moves, it names the collision (the sizes now leave none; the planted case above pins the rule).
  for (const l of plan.labels) for (const s of l.stops) if (s.why?.startsWith('no longer fits')) assert.match(s.why, /overlaps \S+/, 'a move names its collision');
  assert.ok(plan.labels.some((l) => l.why?.startsWith('handover')), 'real route-list handovers are linked');
});

// Each disappearance found by the strict successor check is a separate real-data
// regression: the same label must continue on the very next drawing, not hand over
// to a substitute or reappear after a gap.
const realCarryCases = [
  // 37's list moved along its alignment to [-104.859307, 39.768760] at zoom 14:
  // audit F4 (#833) tightened the bridge-under gap and moved the nearby A line-letter
  // disc from 116 px to 35 px away, so the plan slid the list clear of the collision
  // (its recorded `why` names line-letter:A#36). It still continues 12 -> 14 -> 16.
  ['route-list', '37', [-104.859307, 39.76876], 14, 16],
  // 38's place moved ~50 px at zoom 14 when station names began holding their chosen
  // side while hard-clear (lettering audit F1, 2026-12-15): the same label, still
  // continuing 14 -> 16, now stands at [-104.92036, 39.7747].
  ['route-list', '38', [-104.92036, 39.7747], 14, 16],
  // Audit F6 (#834) leaves a route number off where every route it lists is already
  // named within a screen (390 px), so 11 of 12 FF lists at zoom 12 were dropped and
  // the old pin named one of them. #1003's wider bus corner snap drops the last one
  // too, by the same rule (FF is still lettered at 12), so there is no zoom-12 FF list
  // left to carry and the case is retired rather than pinned to a place that is gone.
  // #834 removed the repeated ART list beside Champa St, letting the street name move
  // ~176 px along its own street; it still carries 14 -> 16.
  ['street-name', 'Champa St', [-104.991509, 39.748665], 14, 16],
  // W 53rd Ave's anchor moved 4.5 px along its street when turnaround
  // sweeps were bounded in metres (#516); the label still carries 14 -> 16.
  ['street-name', 'W 53rd Ave', [-105.078374, 39.79254], 14, 16],
  // #834 also removed a repeated 59 list beside W Coal Mine Ave, moving the street
  // name 26 px along its street; it still carries 14 -> 16.
  ['street-name', 'W Coal Mine Ave', [-105.113349, 39.598029], 14, 16],
];
for (const [kind, text, place, zoom, nextZoom] of realCarryCases) {
  test(`real-data carry regression: ${text} continues from ${zoom} to ${nextZoom}`, { skip: NO_DATA }, () => {
    const [x, y] = toPx(place, zoom);
    const nearby = realCarriedPlan().labels.filter((label) => label.kind === kind && label.stops.some((stop) => {
      if (stop.zoom !== zoom || stop.text !== text) return false;
      const [sx, sy] = toPx(stop.at, zoom);
      // A street name may slide along its own line (carryNames moves it up to half its
      // repeat spacing), so its reported place is checked loosely. A route list was
      // pinned within the plan's own 2 px move rule, but a rebuilt drawing shifts a
      // list by a street length or more when the sheet rules move the labels it must
      // clear (F1 at 38, F4 at 37), so the pin now names
      // its neighbourhood: some label of this text stands within 256 px, and the
      // regression this case guards — the label vanishing at the next zoom with no
      // handover — is still asserted strictly below.
      const within = kind === 'street-name' ? 8 : 256;
      return Math.hypot(x - sx, y - sy) <= within;
    }));
    assert.ok(nearby.length >= 1, `a ${text} label stands at the reported place at ${zoom}`);
    assert.ok(nearby.some((label) => label.stops.some((stop) => stop.zoom === nextZoom)), `the same ${text} label has a placement at ${nextZoom}`);
  });
}

test('a planted overlap and a planted disappearance are caught on the real plan', { skip: NO_DATA }, () => {
  const plan = letteringPlan(realDrawings());
  const at14 = plan.labels.filter((l) => !l.partOf && l.stops.some((s) => s.zoom === 14));
  const [a, b] = at14.filter((l) => l.kind === 'station-name').slice(0, 2);
  assert.ok(a && b);
  const pair = (faults) => faults.some((f) => [f.a, f.b].includes(a.id) && [f.a, f.b].includes(b.id));
  assert.equal(pair(overlapFaults(plan)), false, 'the two names start clear of each other');
  const was = { at: b.stops.find((s) => s.zoom === 14).at, angle: b.stops.find((s) => s.zoom === 14).angle, room: b.stops.find((s) => s.zoom === 14).room };
  Object.assign(b.stops.find((s) => s.zoom === 14), { at: a.stops.find((s) => s.zoom === 14).at, angle: a.stops.find((s) => s.zoom === 14).angle, room: a.stops.find((s) => s.zoom === 14).room });
  assert.equal(pair(overlapFaults(plan)), true, 'a name planted on another is caught');
  Object.assign(b.stops.find((s) => s.zoom === 14), was);
  assert.equal(pair(overlapFaults(plan)), false, 'and putting it back clears the fault');
  // A label at 12 that is missing at 14 is a disappearance unless something takes over.
  const gone = at14.find((l) => l.from === 12);
  const before = gone.stops.slice();
  gone.stops = gone.stops.filter((s) => s.zoom !== 14);
  gone.to = gone.stops.at(-1).zoom;
  assert.ok(carryFaults(plan).some((f) => f.id === gone.id && (f.kind === 'gap' || f.kind === 'gave-way')), 'a label gone from 14 is caught');
  gone.stops = before;
  gone.to = before.at(-1).zoom;
});

test('a label that goes for lack of room with nothing taking over is listed as dropped, not as handed over', () => {
  const plan = letteringPlan(sheets([name(7, '0.0', 'Depot', [0, 0])], []));
  plan.labels[0].why = 'no longer fits at zoom 14: overlaps station-name:9:0#1';
  assert.equal(carryFaults(plan).filter((f) => f.kind === 'gave-way').length, 1, 'the reason is recorded but is not a successor');
  assert.deepEqual(droppedLabels(plan).map((d) => d.id), [plan.labels[0].id], 'but it is still a drop');
  const parent = plan.labels[0];
  const child = (id, zoom, why) => ({
    ...parent, id, parent: parent.id, from: zoom, to: zoom, why,
    stops: [{ ...parent.stops[0], zoom }],
  });
  plan.drawings.push(drawing(4, 16, []));
  const immediate = child('x#2', 14, 'handover: a detailed label replaces it');
  const later = child('x#3', 16, 'appears again at zoom 16');
  const faultsForParent = (p) => carryFaults(p).filter((f) => f.id === parent.id).map((f) => f.kind);
  const dropsForParent = (p) => droppedLabels(p).filter((d) => d.id === parent.id).map((d) => d.id);
  const delayed = { ...plan, labels: [parent, { ...immediate, why: null }, later] };
  assert.deepEqual(faultsForParent(delayed), ['gave-way']);
  assert.deepEqual(dropsForParent(delayed), [parent.id]);
  const handedOver = { ...plan, labels: [parent, immediate, later] };
  assert.deepEqual(faultsForParent(handedOver), []);
  assert.deepEqual(dropsForParent(handedOver), []);
});

test('every later interval of a label that comes back points at the one before it, never at itself', () => {
  const plan = letteringPlan(sheets([name(7, '0.0', 'Depot', [0, 0])], [name(7, '0.0', 'Depot', [0, 0])]), { carry: true });
  for (const l of plan.labels) assert.notEqual(l.parent, l.id, `${l.id} is not its own parent`);
  assert.equal(planFaults(plan).length, 0);
});

test('a returning route list has no parent when its first placement was blocked', () => {
  const routeList = list([-100, 2], [100, 2], '0, 1', '0 1');
  const drawings = [
    drawing(2, 12, [name(7, '0.0', 'Depot', [0, 0]), routeList]),
    drawing(3, 14, []),
    drawing(4, 16, [routeList]),
  ];
  const plan = letteringPlan(drawings, { carry: true });
  const lists = plan.labels.filter((l) => l.kind === 'route-list');
  assert.equal(lists.length, 1);
  assert.deepEqual(lists[0].stops.map((s) => s.zoom), [16]);
  assert.equal(lists[0].parent, null);
  assert.deepEqual(planFaults(plan), []);
});

test('a combined route list can take over a standalone name where their ink meets', () => {
  const street = lineString({ kind: 'bus-street', cls: 'c15', label: 'Test St' }, [at(-100, 0, 12), at(100, 0, 12)]);
  const routes = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
  const routeList = list([-100, -4], [100, -4], routes.join(', '), routes.join(' '), { street: 'Test St' });
  const plan = letteringPlan(sheets([street], [routeList]), { carry: true });
  const old = plan.labels.find((l) => l.kind === 'street-name');
  const combined = plan.labels.find((l) => l.kind === 'route-list');
  assert.equal(old.to, 12);
  assert.equal(combined.parent, old.id);
  assert.equal(combined.stops[0].street, 'Test St');
  assert.match(combined.stops[0].why, /handover/);
  assert.deepEqual(carryFaults(plan), []);
  assert.deepEqual(overlapFaults(plan), []);
});

test('a street name the drawing moves past 48 px stays one carried label', () => {
  // On 12 the name sits mid-street; on 14 the same street names it 60 px (at 14) to
  // the right, farther than a route list may carry but within SIZES.streetEvery / 2.
  const street12 = lineString({ kind: 'bus-street', cls: 'c15', label: 'Test St' }, [at(-100, 0, 12), at(100, 0, 12)]);
  const street14 = lineString({ kind: 'bus-street', cls: 'c15', label: 'Test St' }, [at(-40, 0, 14), at(160, 0, 14)]);
  const plan = letteringPlan(sheets([street12], [street14]), { carry: true });
  const names = plan.labels.filter((l) => l.kind === 'street-name');
  assert.equal(names.length, 1, 'one name carried, not one gone and one added');
  assert.deepEqual(names[0].stops.map((s) => s.zoom), [12, 14]);
  assert.deepEqual(carryFaults(plan), []);
});

// A street name at 12 whose ground a route list takes at 14 without showing the name.
const displacedName = (streetNames) => {
  const street = lineString({ kind: 'bus-street', cls: 'c15', label: 'Test St' }, [at(-100, 0, 12), at(100, 0, 12)]);
  const routes = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
  const routeList = list([-100, -4], [100, -4], routes.join(', '), routes.join(' '));
  return letteringPlan(sheets([street], [routeList]), { carry: true, streetNames });
};
const log = (outcome, name = 'Test St', x = 0) => ({ name, at: at(x, 0, 14), outcome, from: 12, to: 14, reason: 'every stretch near it is taken by a route list' });

test('a list that takes a name\'s place without showing the name is not its successor', () => {
  for (const streetNames of [[], [log('kept')], [log('gave-way', 'Other St')], [log('gave-way', 'Test St', 300)]]) {
    const plan = displacedName(streetNames);
    const old = plan.labels.find((l) => l.kind === 'street-name');
    assert.equal(plan.labels.find((l) => l.kind === 'route-list').parent, null);
    assert.equal(old.loss, undefined);
    assert.deepEqual(carryFaults(plan).map((f) => [f.kind, f.id]), [['gave-way', old.id]]);
  }
});

test('a name the drawing itself gave up is recorded and listed as lost, not handed over', () => {
  const plan = displacedName([log('gave-way')]);
  const old = plan.labels.find((l) => l.kind === 'street-name');
  assert.equal(plan.labels.find((l) => l.kind === 'route-list').parent, null);
  assert.match(old.why, /^lost at zoom 14: the drawing gave this street name up \(every stretch/);
  assert.deepEqual(planReport(plan).losses.map((l) => [l.text, l.zoom]), [['Test St', 14]]);
  assert.deepEqual(droppedLabels(plan).map((d) => d.id), [old.id], 'and it still counts as a drop');
  assert.deepEqual(carryFaults(plan), []);
  assert.deepEqual(overlapFaults(plan), []);
});

// #331 stage 3: basenames folded into the one plan's audits.
import { crossKindOverlaps, placeLabels, withPlaceLabels } from '../scripts/lib/lettering-plan.mjs';
import { sideBox } from '../scripts/lib/basenames.mjs';

const basenamesPlan = (names, frames = [{ zoom: 12, size: 10.5 }, { zoom: 14, size: 10.5 }]) => ({ kind: 'basenames', frames, names });
const placeName = (over = {}) => ({
  id: 'place:town:niwot:-105.16,40.1', kind: 'town', cls: 'town', text: 'NIWOT', rank: 5,
  at: [-105.16, 40.1], side: 'center', from: 12, to: 14, moved: 0, ...over,
});

test('placeLabels: one label, a stop per frame in range, room is the basenames side box', () => {
  const [label] = placeLabels(basenamesPlan([placeName({ side: 'left' })]));
  assert.equal(label.kind, 'place-name');
  assert.deepEqual(label.stops.map((s) => s.zoom), [12, 14]);
  for (const s of label.stops) {
    const box = sideBox('NIWOT', [-105.16, 40.1], s.zoom, 10.5, 'left');
    assert.deepEqual(s.room.map((v) => Math.round(v * 10) / 10), [Math.round((box[2] - box[0]) * 10) / 10, Math.round((box[3] - box[1]) * 10) / 10]);
    const [x, y] = toPx(s.at, s.zoom);
    assert.ok(Math.abs(x - (box[0] + box[2]) / 2) < 1 && Math.abs(y - (box[1] + box[3]) / 2) < 1);
    assert.equal(s.side, 'left');
  }
});

test('placeLabels: a major city is measured at its larger size; out-of-range names drop out', () => {
  const [city] = placeLabels(basenamesPlan([placeName({ cls: 'city', kind: 'city', rank: 3 })]));
  assert.equal(city.stops[0].size, 12.5);
  assert.deepEqual(placeLabels(basenamesPlan([placeName({ from: 13, to: 13 })])), []);
  assert.deepEqual(placeLabels(null), []);
});

test('withPlaceLabels: faults, overlaps and side changes now audit place names too', () => {
  const plan = letteringPlan(sheets([name(7, '0.0', 'Union Station', [0, 0])], [name(7, '0.0', 'Union Station', [0, 0])]));
  const here = at(0, 0, 12);
  const merged = withPlaceLabels(plan, basenamesPlan([
    placeName({ id: 'place:town:here:1,2', at: here, from: 12, to: 12 }),
  ]));
  assert.equal(merged.labels.filter((l) => l.kind === 'place-name').length, 1);
  assert.ok(overlapFaults(merged).some((f) => f.bKind === 'place-name'));
  assert.ok(carryFaults(merged).some((f) => f.kind === 'gave-way' && f.id.startsWith('place:')));
  const moved = withPlaceLabels(plan, basenamesPlan([placeName()]));
  moved.labels.find((l) => l.kind === 'place-name').stops[1].side = 'top';
  assert.equal(sideFaults(moved).length, 1);
  assert.equal(withPlaceLabels(plan, null), plan);
});

test('withPlaceLabels: a place ending where its class band ends is a known end, not a carry fault', () => {
  const plan = { drawings: [{ zoom: 12 }, { zoom: 13 }], labels: [] };
  const frames = [
    { zoom: 12, size: 10.5, classes: ['city', 'town'] },
    { zoom: 13, size: 10.5, classes: ['suburb', 'quarter', 'neighbourhood'] },
  ];
  const merged = withPlaceLabels(plan, basenamesPlan([placeName({ from: 12, to: 12 })], frames));
  assert.equal(merged.labels[0].bandEnd, true, 'the next drawing letters another band');
  assert.deepEqual(carryFaults(merged), []);
  // Without the class record, the same end is still an unexplained gave-way.
  const plain = withPlaceLabels(plan, basenamesPlan([placeName({ from: 12, to: 12 })]));
  assert.equal(plain.labels[0].bandEnd, false);
  assert.ok(carryFaults(plain).some((f) => f.kind === 'gave-way'));
});

test('withPlaceLabels: stops expand to intermediate drawings the basenames plan does not frame', () => {
  const plan = { drawings: [{ zoom: 12 }, { zoom: 13 }, { zoom: 14 }], labels: [] };
  const merged = withPlaceLabels(plan, basenamesPlan([placeName()]));
  const [label] = merged.labels;
  assert.deepEqual(label.stops.map((s) => s.zoom), [12, 13, 14]);
  assert.deepEqual(label.stops[1].room, label.stops[0].room);
  assert.ok(!carryFaults(merged).some((f) => f.kind === 'gap'));
});

// #235 stage 2 room accounting: a place name sharing ink with a sheet label is
// a fault like any other overlap (check:plan no longer exempts cross-kind
// pairs); crossKindOverlaps names them for the report.
test('crossKindOverlaps: place-vs-sheet ink is classified cross-kind and stays a fault', () => {
  const plan = letteringPlan(sheets([name(7, '0.0', 'Union Station', [0, 0])], [name(7, '0.0', 'Union Station', [0, 0])]));
  const merged = withPlaceLabels(plan, basenamesPlan([
    placeName({ id: 'place:town:here:1,2', at: at(0, 0, 12), from: 12, to: 12 }),
    placeName({ id: 'place:town:far:3,4', at: at(1, 1, 12), from: 12, to: 12 }),
  ]));
  const cross = crossKindOverlaps(merged);
  assert.ok(cross.length >= 1, 'the place on the station name is cross-kind');
  assert.ok(cross.every((f) => (f.aKind === 'place-name') !== (f.bKind === 'place-name')));
  assert.deepEqual(cross, overlapFaults(merged).filter((f) => (f.aKind === 'place-name') !== (f.bKind === 'place-name')));
  assert.ok(overlapFaults(merged).length >= cross.length, 'cross-kind pairs are faults in the full overlap audit, not exempted');
});
