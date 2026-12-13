// A family RTD draws once whose timetable routes each go their own way is drawn as separate
// lines (#306), on made-up feeds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { forkedFamilies, forkedStops, splitForks } from '../scripts/lib/forks.mjs';
import { matchGtfs } from '../scripts/lib/gtfs.mjs';
import { commonNames } from '../scripts/lib/common-names.mjs';
import { SHEETS, drawSheet, toLonLat, toPx } from '../scripts/lib/sheets.mjs';
import { familyCard, pickFrom, routeList } from '../public/js/sheets/pick.js';
import { readView, renamedRoutes } from '../public/js/sheets/address.js';
import { buildIndex, find } from '../public/js/search/find.js';

// About 85 m per 0.001 of longitude and 111 m per 0.001 of latitude here.
const P = (e, n) => [-105 + e * 0.001, 39.75 + n * 0.001];
const shapes = {
  upper: [P(0, 0), P(30, 0), P(60, 20)], // a trunk, then north-east on its own
  lower: [P(0, 0), P(30, 0), P(60, -20)], // the same trunk, then south-east
  short: [P(0, 0), P(30, 0)], // only the trunk
};
// Each use is one route on one shape, with weekday departures at these hours (all day unless said).
const ALL_DAY = [8, 11, 13, 15, 17];
const feed = (uses) => {
  const trips = uses.flatMap(([r, s, hours = ALL_DAY], u) => hours.map((h) => [r, s, `${u}-${h}`, h]));
  return {
  'trips.txt': ['route_id,service_id,trip_id,shape_id,direction_id', ...trips.map(([r, s, id]) => `${r},wk,${id},${s},0`)].join('\n'),
  'stop_times.txt': ['trip_id,departure_time,stop_sequence', ...trips.map(([, , id, h]) => `${id},${h}:00:00,1`)].join('\n'),
  'shapes.txt': ['shape_id,shape_pt_lon,shape_pt_lat,shape_pt_sequence', ...Object.entries(shapes).flatMap(([id, pts]) => pts.map(([x, y], i) => `${id},${x},${y},${i}`))].join('\n'),
  };
};
const days = (service) => ({ weekday: { services: [service] } });
const gtfsRoute = (id) => ({ route_id: id, route_short_name: id, route_long_name: 'Parker Rd', route_type: '3' });
// RTD's map draws the family as one feature: both ways.
const mapLine = () => ({ type: 'Feature', properties: { route: '7', name: 'Parker Rd' }, geometry: { type: 'MultiLineString', coordinates: [shapes.upper, [P(30, 0), P(60, -20)]] } });
const run = (uses, ids) => {
  const feature = mapLine();
  const matches = new Map([['7', matchGtfs(feature.properties, ids.map(gtfsRoute))]]);
  const forked = forkedFamilies(feed(uses), days('wk'), matches);
  return { forked, matches, features: splitForks([feature], matches, forked) };
};
const reaches = (f, [x, y]) => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates).flat().some((p) => Math.hypot(p[0] - x, p[1] - y) < 0.0006);

test('timetable routes that each go their own way all day are drawn as separate lines', () => {
  const { features, matches } = run([['7A', 'upper'], ['7B', 'lower']], ['7A', '7B']);
  assert.deepEqual(features.map((f) => [f.properties.route, f.properties.code]), [['7A', '7'], ['7B', '7']]);
  assert.deepEqual([...matches].map(([code, found]) => [code, found.map((r) => r.route_id)]), [['7A', ['7A']], ['7B', ['7B']]]);
  const [a, b] = features;
  for (const f of features) assert.ok(reaches(f, P(0, 0)) && reaches(f, P(30, 0)), 'each keeps the shared trunk');
  assert.ok(reaches(a, P(60, 20)) && !reaches(a, P(60, -20)), "and only its own way: the first's");
  assert.ok(reaches(b, P(60, -20)) && !reaches(b, P(60, 20)), "the second's");
});

test('a short turn or a rush-hour way does not part a family', () => {
  const { features, forked } = run([['7A', 'upper'], ['7B', 'short']], ['7A', '7B']);
  assert.equal(forked.forks.size, 0);
  assert.deepEqual(features.map((f) => f.properties.route), ['7']);
  assert.equal(run([['7A', 'upper'], ['7B', 'lower', [7, 8, 17]]], ['7A', '7B']).forked.forks.size, 0, 'a rush-hour way');
});

test('beside two lines that part a family, its other members stay a line of their own', () => {
  const { features } = run([['7A', 'upper'], ['7B', 'lower'], ['7C', 'short']], ['7A', '7B', '7C']);
  assert.deepEqual(features.map((f) => f.properties.route), ['7A', '7B', '7C']);
});

test('trips off the counted days make no fork', () => {
  const feature = mapLine();
  const matches = new Map([['7', ['7A', '7B'].map(gtfsRoute)]]);
  assert.equal(forkedFamilies(feed([['7A', 'upper'], ['7B', 'lower']]), days('sat'), matches).forks.size, 0);
  assert.deepEqual(splitForks([feature], matches, forkedFamilies(feed([]), days('wk'), matches)), [feature]);
});

test("RTD's stop lists name the separated routes that call", () => {
  const { forked } = run([['7A', 'upper'], ['7B', 'lower']], ['7A', '7B']);
  const stops = ['trunk', 'north', 'quiet', 'other'].map((id) => ({ properties: { id, routes: id === 'other' ? '35' : '35, 7' } }));
  forkedStops(stops, forked.forks, new Map([['trunk', new Set(['7A', '7B'])], ['north', new Set(['7A'])]]));
  assert.deepEqual(stops.map((s) => s.properties.routes), ['35, 7A, 7B', '35, 7A', '35, 7A, 7B', '35']);
});

test('the build separates forked families before anything reads their routes', async () => {
  const build = await readFile(new URL('../scripts/build-data.mjs', import.meta.url), 'utf8');
  const at = (text) => build.indexOf(text);
  assert.ok(at('splitForks(geo.routes') > 0 && at('splitForks(geo.routes') < at('riderNames(matches)'));
  assert.ok(at('forkedStops(geo.stops') > 0 && at('forkedStops(geo.stops') < at('stopLines(p.routes'));
});

test('a street too short for both separated names gives their common name, and still means both', () => {
  const sheet = { ...SHEETS.find((s) => s.id === 3), streets: 'near' };
  const origin = toPx([-105, 39.75], sheet.zoom);
  const at = (x) => toLonLat([origin[0] + x, origin[1]], sheet.zoom);
  const all = (features) => ({ type: 'FeatureCollection', features });
  const routes = ['7LOCAL', '7DETOUR'].map((route) => ({ type: 'Feature', properties: { mode: 'bus', route, code: '7' }, geometry: { type: 'LineString', coordinates: [at(0), at(600)] } }));
  const lists = (length) => drawSheet({ routes: all(routes), stations: all([]), terminals: null, streets: all([
    { type: 'Feature', properties: { mode: 'bus', cls: 'c15', routes: '7LOCAL 7DETOUR', n: 2, hw: 15, zoom: 'near' }, geometry: { type: 'LineString', coordinates: [at(0), at(length)] } },
  ]) }, sheet).features.filter((f) => /^bus-(label|stack)$/.test(f.properties.kind)).map((f) => f.properties);
  assert.deepEqual([...new Set(lists(600).map((p) => p.label))], ['7DETOUR, 7LOCAL'], 'where there is room, both names');
  const short = Array.from({ length: 60 }, (_, i) => 20 + i * 2).map(lists).find((l) => l.length);
  assert.deepEqual([short[0].label, short[0].routes], ['7', '7DETOUR, 7LOCAL']);
  assert.equal(pickFrom({ label: short[0] }).bus, '7DETOUR, 7LOCAL');
  assert.deepEqual([commonNames(routes).shorter('3 7LOCAL'), commonNames(routes).shorter('3 7DETOUR 7LOCAL 9')], ['3 7LOCAL', '3 7 9'], 'one line alone keeps its own name');
});

test('an old link or search by the family name still reaches every route it was split into', () => {
  const { features } = run([['7U', 'upper'], ['7L', 'lower']], ['7U', '7L']);
  // As directory.json lists them (scripts/lib/directory.mjs), beside a route that never split.
  const directory = [...features.map((f) => ({ route: f.properties.route, code: f.properties.code, mode: 'bus' })), { route: '8', mode: 'bus' }];
  const drawn = { bus: directory.map((r) => r.route), rail: [] };
  const { pick } = readView('#14/39.75000/-104.99000/bus/7');
  const names = renamedRoutes(directory, drawn, pick);
  assert.deepEqual(names.sort(), ['7L', '7U']);
  const card = familyCard(pick.route, names);
  assert.equal(card.title, 'Route 7');
  assert.deepEqual(routeList(card.bus), names);
  assert.deepEqual(find(buildIndex({ directory: { routes: directory } }), '7').routes.map((m) => m.e.r.route).sort(), ['7L', '7U']);
  assert.deepEqual(renamedRoutes(directory, drawn, { mode: 'rail', route: '7' }), []);
  assert.deepEqual(renamedRoutes(directory, drawn, { mode: 'bus', route: '9' }), [], 'a name no route came from keeps no pick');
  assert.deepEqual(renamedRoutes(directory, { bus: ['7L'] }, pick), ['7L'], 'only routes the sheets draw are offered');
});
