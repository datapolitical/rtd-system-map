import test from 'node:test';
import assert from 'node:assert/strict';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { selectableStops, stopsFor, routeStopSource, nearestStop, markCenter, routeStopLayers, nearestMark } from '../public/js/route-stops.js';

const point = (id, coordinates, properties) => ({ type: 'Feature', geometry: { type: 'Point', coordinates }, properties: { id, ...properties } });
const drawing = { features: [
  point('east', [10, 20], { kind: 'stop', routes: '9, 9L', heading: 'Eastbound' }),
  point('west', [12, 20], { kind: 'stop', routes: '9', heading: 'Westbound', letter: 'C' }),
  point('express', [15, 20], { kind: 'stop', routes: '9L' }),
  point('noise', [30, 30], { kind: 'letter', route: '9' }),
] };
const stations = { features: [
  point(7, [10, 18], { served: true, lines: 'R S', name: 'Interchange' }),
  point(8, [14, 18], { served: true, lines: 'RR', name: 'Another line' }),
  point(9, [16, 18], { served: false, lines: 'R' }),
] };
const rawStops = { features: [
  point('east', [9, 19], { routes: '9, 9L', lines: '9 9L' }),
  point('west', [11, 19], { routes: '9', lines: '9' }),
  point('express', [15, 20], { routes: '9L', lines: '9L' }),
  point('terminal', [18, 20], { routes: '9', lines: '9', terminal: 1 }),
  point('unserved', [20, 20], { routes: '9', lines: '' }),
  point('rail-platform', [10, 18], { routes: 'R', lines: 'R', platform: 1 }),
] };
const routes = { features: ['9', '9L'].map((route) => ({ properties: { mode: 'bus', route } })) };
const data = selectableStops(drawing, stations, rawStops, routes);

test('only actual bus marks and served rail stations enter the selectable data', () => {
  assert.equal(data.features.length, 6);
  assert.deepEqual(data.features[0].geometry, drawing.features[0].geometry, 'use the drawn mark, not a survey-point guess');
  assert.equal(data.features[3].properties.id, 'terminal', 'include a terminal hidden by the ordinary drawing');
  assert.equal(data.features[4].properties.id, 7, 'keep the station id for its departure platforms');
  assert.equal(new Set(data.features.map((f) => f.properties.key)).size, data.features.length);
});

test('a line reveals every direction, with exact route and mode membership', () => {
  assert.deepEqual(stopsFor(data, { mode: 'bus', route: '9' }).features.map((f) => f.properties.id), ['east', 'west', 'terminal']);
  assert.deepEqual(stopsFor(data, { mode: 'bus', route: '9L' }).features.map((f) => f.properties.id), ['east', 'express']);
  assert.deepEqual(stopsFor(data, { mode: 'rail', route: 'R' }).features.map((f) => f.properties.id), [7]);
  assert.equal(stopsFor(data, { mode: 'bus', route: 'R' }).features.length, 0);
  assert.equal(stopsFor(data, null).features.length, 0);
});

test('a merged drawing mark never lends another physical stop its service', () => {
  const raw = { features: [point('east', [9, 19], { routes: '9', lines: '9' })] };
  const exact = selectableStops(drawing, stations, raw, routes);
  assert.equal(stopsFor(exact, { mode: 'bus', route: '9L' }).features.length, 0);
  assert.equal(stopsFor(exact, { mode: 'bus', route: '9' }).features[0].properties.id, 'east');
});

test('nearby marks choose the nearest within the 44px touch target, independent of tile order', () => {
  const project = ([x, y]) => ({ x, y });
  assert.equal(nearestStop(data.features, { x: 12, y: 21 }, project).properties.id, 'west');
  assert.equal(nearestStop([...data.features].reverse(), { x: 12, y: 21 }, project).properties.id, 'west');
  assert.equal(nearestStop([data.features[0]], { x: 10, y: 42 }, project).properties.id, 'east');
  assert.equal(nearestStop([data.features[0]], { x: 10, y: 42.1 }, project), null);
  assert.equal(nearestStop([], { x: 0, y: 0 }, project), null);
  assert.deepEqual(markCenter(data.features[0]), [10, 20]);
  assert.deepEqual(markCenter({ geometry: { coordinates: [[10, 20], [14, 24]] } }), [12, 22]);
});

test('the first pick loads once; concurrent picks keep their own data; failed reads can retry', async () => {
  let calls = 0;
  const read = routeStopSource('stops', async () => { calls++; return data; });
  const [a, b] = await Promise.all([read({ mode: 'bus', route: '9' }), read({ mode: 'rail', route: 'R' })]);
  assert.equal(calls, 1);
  assert.equal(a.features.length, 3);
  assert.equal(b.features.length, 1);
  let attempt = 0;
  const retry = routeStopSource('stops', async () => { if (!attempt++) throw Error('offline'); return data; });
  await assert.rejects(retry({ mode: 'bus', route: '9' }), /offline/);
  assert.equal((await retry({ mode: 'bus', route: '9' })).features.length, 3);
  const invalid = routeStopSource('stops', async () => ({}));
  await assert.rejects(invalid({ mode: 'bus', route: '9' }), /unreadable/);
});

test('selected stops remain drawn between drawing bands in either theme', () => {
  for (const ground of ['#fafafa', '#121212']) {
    const layers = routeStopLayers({ ground, pick: '#777777' });
    assert.deepEqual(validateStyleMin({ version: 8, sources: { 'route-stops': { type: 'geojson', data } }, layers }).map((e) => e.message), []);
    assert.ok(layers.every((l) => l.minzoom === undefined && l.maxzoom === undefined && !l.metadata));
  }
});

test('a crowded tap box resolves to the nearest mark, not the first listed', () => {
  const project = ([x, y]) => ({ x, y });
  const a = point('a', [10, 10], {});
  const b = point('b', [14, 12], {});
  const bar = { geometry: { coordinates: [[0, 10], [20, 10]] } };
  assert.equal(nearestMark([a, b], { x: 13, y: 11 }, project).properties.id, 'b');
  assert.equal(nearestMark([b, a], { x: 13, y: 11 }, project).properties.id, 'b', 'tile order does not matter');
  assert.equal(nearestMark([bar, b], { x: 9, y: 12 }, project), bar, 'a station bar is measured at its middle');
  assert.equal(nearestMark([], { x: 0, y: 0 }, project), null);
});

