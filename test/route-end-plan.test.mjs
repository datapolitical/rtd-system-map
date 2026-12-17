// #331: a picked route's end names are a kind in the one lettering plan. Each end is a
// track across the drawings: dropped where a station name the pick shows already says the
// place within both radii, on a side clear of the sheet lettering, and the page reads the
// result (route-ends.json) instead of deciding. Drawings here are small and synthetic; the
// distances are the ones the #841 evidence measured (Union 44 px at z16, Colfax 363 px).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KINDS, carryFaults, endBox, namedWhilePicked, planFaults, routeEndLabels, routeEndReport, routeEndsFile, sideFaults, withRouteEnds } from '../scripts/lib/lettering-plan.mjs';
import { toLonLat, toPx } from '../scripts/lib/sheets.mjs';
import { plannedEnds } from '../public/js/sheets/route-ends.js';

const UNION = [-105.000558, 39.753394];
const COLFAX = [-104.82309, 39.740066];
const ZOOMS = [{ id: 2, zoom: 12 }, { id: 3, zoom: 14 }, { id: 4, zoom: 16 }];
// A point `dx` px east and `dy` px south of `at` on a drawing at `zoom`.
const off = (at, dx, dy, zoom) => { const [x, y] = toPx(at, zoom); return toLonLat([x + dx, y + dy], zoom); };
const name = (text, at, extra = {}) => ({ type: 'Feature', properties: { kind: 'station', shape: 'name', text, ...extra }, geometry: { type: 'Point', coordinates: at } });
const drawings = (features) => ZOOMS.map((d) => ({ ...d, features: typeof features === 'function' ? features(d) : features }));
const empty = (ds) => ({ drawings: ds.map(({ id, zoom }) => ({ id, zoom })), labels: [] });
const route15 = { routes: [{ mode: 'bus', route: '15', goes: [{ name: 'Union Station', at: UNION }, { name: 'Colfax Station', at: COLFAX }] }] };

test('route-end is a kind of the one plan', () => {
  assert.ok(KINDS.includes('route-end'));
});

test('an end a station name says 44 px away is dropped on every drawing; Colfax, 363 px from its name, keeps its end', () => {
  // The station names sit where the #841 dumps measured them at z16: the same ground at every zoom.
  const unionName = off(UNION, 44, 0, 16);
  const colfaxName = off(COLFAX, 0, -363, 16);
  const ds = drawings([name('Union Station', unionName), name('Colfax', colfaxName)]);
  const labels = routeEndLabels(ds, route15, empty(ds));
  assert.deepEqual(labels.map((l) => l.text), ['Colfax Station'], 'only Colfax is named');
  const [colfax] = labels;
  assert.deepEqual(colfax.stops.map((s) => s.zoom), [12, 14, 16], 'Colfax is named on every drawing');
  assert.equal(colfax.id, 'route-end:bus:15:1#1');
  assert.equal(colfax.stops[0].side, 'top', 'the first clear side');
  assert.deepEqual(colfax.stops[0].anchor, COLFAX, 'anchored at the end RTD\'s trips reach');
  const plan = withRouteEnds(empty(ds), ds, route15);
  assert.deepEqual(planFaults(plan), []);
  assert.deepEqual(carryFaults(plan), []);
  assert.deepEqual(sideFaults(plan), []);
});

test('the same name far away does not silence an end, nor does a different station near it', () => {
  const ds = drawings([name('Union Station', off(UNION, 0, 400, 16)), name('Pepsi Center', off(UNION, 10, 0, 16))]);
  const labels = routeEndLabels(ds, route15, empty(ds));
  assert.deepEqual(labels.map((l) => l.text).sort(), ['Colfax Station', 'Union Station']);
});

test('only a name that shows while this route is picked carries its end', () => {
  const at = off(UNION, 20, 0, 16);
  const pick = { mode: 'bus', route: '15' };
  assert.equal(namedWhilePicked({ alt: '|28|' }, pick), false, 'placed again for another pick');
  assert.equal(namedWhilePicked({ alt: '|15|' }, pick), true, 'placed again for this pick');
  assert.equal(namedWhilePicked({ under: '|15|' }, pick), false, 'gives way for this pick');
  assert.equal(namedWhilePicked({ under: '|28|' }, pick), true);
  assert.equal(namedWhilePicked({ edge: 'n' }, pick), false, 'an edge-tagged name never shows');
  assert.equal(namedWhilePicked({ railAlt: '|A|' }, pick), false, 'a rail line\'s own placement');
  assert.equal(namedWhilePicked({ railAlt: '|A|' }, { mode: 'rail', route: 'A' }), true);
  const hidden = drawings([name('Union Station', at, { under: '|15|' })]);
  assert.ok(routeEndLabels(hidden, route15, empty(hidden)).some((l) => l.text === 'Union Station'), 'a name that gives way for the pick does not carry the end');
  const shown = drawings([name('Union Station', at, { alt: '|15|' })]);
  assert.ok(!routeEndLabels(shown, route15, empty(shown)).some((l) => l.text === 'Union Station'), 'the pick\'s own placement does');
});

test('an end takes a side clear of the sheet lettering, and a change of side has its own reason', () => {
  const ds = drawings([]);
  const [w, h] = endBox('Colfax Station');
  // A station name's ink right under Colfax on the z16 drawing only, where 'top' would put the end.
  const [x, y] = toPx(COLFAX, 16);
  const blocker = { id: 'station-name:9:0#1', kind: 'station-name', partOf: null, from: 16, to: 16,
    stops: [{ zoom: 16, at: toLonLat([x, y + 11 + h / 2], 16), angle: 0, room: [w + 20, h] }] };
  const plan = { ...empty(ds), labels: [blocker] };
  const colfax = routeEndLabels(ds, { routes: [{ mode: 'bus', route: '15', goes: [{ name: 'Colfax Station', at: COLFAX }] }] }, plan)[0];
  assert.deepEqual(colfax.stops.map((s) => s.side), ['top', 'top', 'bottom']);
  assert.match(colfax.stops[2].sideWhy, /^top would cover station-name:9:0#1/);
  assert.equal(colfax.stops[2].crowded, undefined, 'bottom is clear');
  assert.deepEqual(sideFaults(withRouteEnds(plan, ds, { routes: [{ mode: 'bus', route: '15', goes: [{ name: 'Colfax Station', at: COLFAX }] }] })), []);
});

test('a route\'s two ends never sit on each other', () => {
  const near = off(UNION, 30, 0, 12);
  const ds = drawings([]);
  const dir = { routes: [{ mode: 'bus', route: '9', goes: [{ name: 'Alpha Park', at: UNION }, { name: 'Beta Park', at: near }] }] };
  const plan = withRouteEnds(empty(ds), ds, dir);
  assert.deepEqual(routeEndReport(plan).overlaps, []);
  // Ends of different routes are never shown together, so they may share ground.
  const two = withRouteEnds(empty(ds), ds, { routes: [{ mode: 'bus', route: '1', goes: [{ name: 'Alpha Park', at: UNION }] }, { mode: 'bus', route: '2', goes: [{ name: 'Alpha Park', at: UNION }] }] });
  assert.equal(routeEndReport(two).overlaps.length, 0);
});

test('when sheet lettering covers every side, a route\'s two ends still keep off each other (check:plan, z8.75 routes 1 and 14)', () => {
  const ds = drawings([]);
  // One wide label's ink over all the ground around both ends, on every drawing.
  const cover = { id: 'route-list:x#1', kind: 'route-list', partOf: null, from: 12, to: 16,
    stops: ZOOMS.map(({ zoom }) => ({ zoom, at: UNION, angle: 0, room: [2000, 2000] })) };
  const plan = { ...empty(ds), labels: [cover] };
  const dir = { routes: [{ mode: 'bus', route: '1', goes: [{ name: 'Alpha Park', at: UNION }, { name: 'Beta Park', at: off(UNION, 4, 0, 12) }] }] };
  const ends = routeEndLabels(ds, dir, plan);
  assert.ok(ends.every((l) => l.stops.every((s) => s.crowded)), 'no side is clear of the sheet lettering');
  assert.deepEqual(routeEndReport({ ...plan, labels: [...plan.labels, ...ends] }).overlaps, []);
  assert.deepEqual(sideFaults({ ...plan, labels: ends }), []);
});

test('an end a station name carries on one drawing yields there, and comes back as a new track with its reason', () => {
  // The station name is beside the end on the z14 drawing only.
  const ds = drawings((d) => (d.zoom === 14 ? [name('Union Station', off(UNION, 10, 0, 14))] : [name('Union Station', off(UNION, 0, 500, d.zoom))]));
  const plan = withRouteEnds(empty(ds), ds, { routes: [{ mode: 'rail', route: 'A', goes: [{ name: 'Union Station', at: UNION }] }] });
  const ends = plan.labels.filter((l) => l.kind === 'route-end');
  assert.deepEqual(ends.map((l) => [l.id, l.from, l.to]), [['route-end:rail:A:0#1', 12, 12], ['route-end:rail:A:0#2', 16, 16]]);
  assert.deepEqual(ends[0].yields, { zoom: 14, station: 'Union Station' });
  assert.equal(ends[1].parent, 'route-end:rail:A:0#1');
  assert.match(ends[1].why, /no longer sits within 60 px and 150 m/);
  assert.deepEqual(carryFaults(plan), [], 'yielding to the station name is a recorded reason, not a gave-way');
  assert.deepEqual(routeEndReport(plan).carried, [{ id: 'route-end:rail:A:0#1', zoom: 14, station: 'Union Station' }]);
});

test('the page draws the planned ends of the active drawing and decides nothing', () => {
  const ds = drawings((d) => (d.zoom === 16 ? [name('Union Station', off(UNION, 44, 0, 16))] : []));
  const file = routeEndsFile(withRouteEnds(empty(ds), ds, route15));
  assert.deepEqual(Object.keys(file.routes), ['bus:15']);
  const [union, colfax] = file.routes['bus:15'];
  assert.equal(union.name, 'Union Station');
  assert.deepEqual(Object.keys(union.sides).sort(), ['2', '3'], 'Union is dropped on the z16 drawing only');
  assert.deepEqual(Object.keys(colfax.sides).sort(), ['2', '3', '4']);
  const at16 = plannedEnds(file, { mode: 'bus', route: '15' }, 4);
  assert.deepEqual(at16.features.map((f) => [f.properties.name, f.properties.side]), [['Colfax Station', 'top']]);
  assert.equal(plannedEnds(file, { mode: 'bus', route: '15' }, 2).features.length, 2);
  assert.equal(plannedEnds(file, { mode: 'rail', route: '15' }, 4), null, 'no plan for the route: the page falls back to the directory');
  assert.equal(plannedEnds(null, { mode: 'bus', route: '15' }, 4), null);
});
