// #366: Live's alert marks never sit on a name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { candidates, chooseOffset, boxAt, HALF, HOME, TAG, nameLayerIds, placeAlerts, spreadTrains, settleMarks, trainScale } from '../public/js/live-places.js';

const meets = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

test('a mark stays at its own corner when no name is near', () => {
  assert.deepEqual(chooseOffset(100, 100, 'closed', () => false), HOME.closed);
  assert.deepEqual(chooseOffset(100, 100, 'route', () => false), [0, 0]);
});

test('a mark moves off a name beside its stop and its box misses the name', () => {
  const name = [105, 80, 190, 100]; // a station name up and to the right of the stop
  const off = chooseOffset(100, 100, 'closed', (b) => meets(b, name));
  assert.ok(off);
  assert.notDeepEqual(off, HOME.closed);
  assert.equal(meets(boxAt(100, 100, off, HALF.closed), name), false);
});

test('a mark is kept as near its corner as it can be', () => {
  const name = [105, 80, 190, 100];
  const off = chooseOffset(100, 100, 'closed', (b) => meets(b, name));
  const dist = (o) => Math.hypot(o[0] - HOME.closed[0], o[1] - HOME.closed[1]);
  const tried = candidates('closed');
  for (const o of tried.slice(0, tried.findIndex((t) => t[0] === off[0] && t[1] === off[1]))) assert.ok(meets(boxAt(100, 100, o, HALF.closed), name), `${o} was clear but passed over`);
  assert.ok(dist(off) <= 40);
});

test('a mark with no clear spot within reach is left out, not drawn over a name', () => {
  assert.equal(chooseOffset(100, 100, 'elevator', () => true), null);
});

test('name layers are the lettering: not Live, the keep-off marks, or hidden layers', () => {
  assert.deepEqual(nameLayerIds({ layers: [
    { id: 'station-name', type: 'symbol', layout: { 'text-field': 'x' } },
    { id: 'stop-mark', type: 'symbol', layout: { 'icon-image': 'm' } },
    { id: 'keep-off-controls', type: 'symbol', layout: { 'text-field': 'O' }, paint: { 'text-opacity': 0 } },
    { id: 'live-bus-numbers', type: 'symbol', layout: { 'text-field': 'x' } },
    { id: 'off', type: 'symbol', layout: { 'text-field': 'x', visibility: 'none' } },
  ] }), ['station-name']);
});

const mapWith = (names) => ({
  getStyle: () => ({ layers: [{ id: 'names', type: 'symbol', layout: { 'text-field': 'x' } }] }),
  getCanvas: () => ({ clientWidth: 390, clientHeight: 844 }),
  project: ([x, y]) => ({ x, y }),
  queryRenderedFeatures: ([[x0, y0], [x1, y1]]) => names.filter((n) => meets([x0, y0, x1, y1], n)).map(() => ({})),
});

test('placeAlerts moves each mark off the names in view, skips off-screen ones, and reports changes', () => {
  const f = (kind, x, y) => ({ properties: { kind }, geometry: { coordinates: [x, y] } });
  const features = [f('closed', 100, 100), f('route', 100, 300), f('elevator', 5000, 5000)];
  const map = mapWith([[104, 80, 200, 100], [80, 292, 130, 312]]);
  assert.equal(placeAlerts(map, features), 2);
  for (const [i, ft] of features.slice(0, 2).entries()) {
    const { x, y } = { x: ft.geometry.coordinates[0], y: ft.geometry.coordinates[1] };
    assert.equal(map.queryRenderedFeatures([[boxAt(x, y, ft.properties.off, 10)[0], boxAt(x, y, ft.properties.off, 10)[1]], [boxAt(x, y, ft.properties.off, 10)[2], boxAt(x, y, ft.properties.off, 10)[3]]]).length, 0, `mark ${i}`);
    assert.equal(ft.properties.hide, false);
  }
  assert.equal(features[2].properties.off, undefined);
  assert.equal(placeAlerts(map, features), 0, 'a second pass over the same view changes nothing');
});

test('placeAlerts hides a mark boxed in by names', () => {
  const features = [{ properties: { kind: 'closed' }, geometry: { coordinates: [100, 100] } }];
  const map = mapWith([[0, 0, 400, 400]]);
  placeAlerts(map, features);
  assert.equal(features[0].properties.hide, true);
});

test('the alert layers draw each mark at its own offset and skip a hidden one', async () => {
  const { alertLayers } = await import('../public/js/live.js');
  for (const l of alertLayers()) {
    assert.deepEqual(l.filter[0], 'all', l.id);
    assert.ok(JSON.stringify(l.filter).includes('"hide"'), `${l.id} hides`);
    assert.ok(JSON.stringify(l.layout['icon-offset']).includes('"off"'), `${l.id} offset`);
  }
});

test('marks on one stop never sit on each other, and a route badge keeps its letter clear of names', () => {
  const f = (kind) => ({ properties: { kind }, geometry: { coordinates: [100, 100] } });
  const features = [f('route'), f('closed'), f('elevator')];
  const map = mapWith([]);
  placeAlerts(map, features);
  const boxes = features.map((ft) => boxAt(100, 100, ft.properties.off, HALF[ft.properties.kind], TAG[ft.properties.kind] ?? 0));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) assert.equal(meets(boxes[i], boxes[j]), false, `${i} and ${j}`);
  const name = [112, 90, 160, 110]; // a name where the route badge's letter would be
  const [route] = [f('route')];
  placeAlerts(mapWith([name]), [route]);
  assert.equal(meets(boxAt(100, 100, route.properties.off, HALF.route, TAG.route), name), false);
});

const trainMap = (zoom = 11) => ({ getCanvas: () => ({ clientWidth: 390, clientHeight: 844 }), getZoom: () => zoom, project: ([x, y]) => ({ x, y }) });
const train = (id, x, y) => ({ properties: { mode: 'rail', id }, geometry: { coordinates: [x, y] } });

test('trains stacked on one spot are fanned apart so no two pins sit within a pin of each other', () => {
  const stack = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => train(id, 200, 300));
  assert.equal(spreadTrains(trainMap(), stack), 7);
  const at = stack.map((f) => [200 + f.properties.spread[0], 300 + f.properties.spread[1]]);
  for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) assert.ok(Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1]) >= 20, `${i},${j}`);
  assert.ok(stack.every((f) => Array.isArray(f.properties.toff)), 'letters move with their pins');
  assert.equal(spreadTrains(trainMap(), stack), 0, 'a second pass changes nothing');
});

test('a train alone keeps its place, and one that was fanned goes back when its neighbour leaves', () => {
  const alone = train('x', 50, 50), pair = [train('p', 200, 300), train('q', 205, 300)];
  assert.equal(spreadTrains(trainMap(), [alone, ...pair]), 2);
  assert.equal(alone.properties.spread, undefined);
  const [p, q] = pair;
  assert.notDeepEqual(p.properties.spread, q.properties.spread);
  q.geometry.coordinates = [300, 400];
  spreadTrains(trainMap(), pair);
  assert.equal(p.properties.spread, undefined);
});

test('the train layer draws each pin at its own offset', async () => {
  const { vehicleLayers } = await import('../public/js/live.js');
  const l = vehicleLayers('light').find((x) => x.id === 'live-trains');
  assert.ok(JSON.stringify(l.layout['icon-offset']).includes('"spread"'));
  assert.ok(JSON.stringify(l.layout['text-offset']).includes('"toff"'));
});

// Train de-crowding must never stop alert marks from stepping off names (#366: a throw in the idle step once left them on names).
const settleArgs = (over = {}) => {
  const calls = { vehicles: 0, alerts: 0 };
  const mark = { properties: { kind: 'closed' }, geometry: { coordinates: [100, 100] } };
  const name = [90, 90, 120, 110];
  const map = { ...mapWith([name]), getZoom: () => 12 };
  return { calls, map, args: {
    positions: { features: [train('a', 200, 300), train('b', 205, 300)] }, alertData: { features: [mark] },
    setVehicles: () => calls.vehicles++, setAlerts: () => calls.alerts++, trainsFrom: 11, numbersFrom: 12, numbers: () => 0, ...over,
  } };
};

test('alert placement still runs when train de-crowding throws', () => {
  const { calls, args } = settleArgs();
  const orig = console.warn; console.warn = () => {};
  try {
    // project throws for the trains' places only, as spreadTrains uses it; the alert mark's place still works
    const real = mapWith([[90, 90, 120, 110]]);
    const both = { ...real, getZoom: () => 12, project: (c) => { if (c[0] === 200 || c[0] === 205) throw new Error('boom'); return real.project(c); } };
    const failed = settleMarks(both, args);
    assert.deepEqual(failed, ['trains']);
  } finally { console.warn = orig; }
  assert.equal(calls.alerts, 1, 'alert marks were placed');
});

test('alert placement and train de-crowding both run when nothing throws', () => {
  const { calls, map, args } = settleArgs();
  const real = mapWith([[90, 90, 120, 110]]);
  const failed = settleMarks({ ...real, getZoom: () => 12 }, args);
  assert.deepEqual(failed, []);
  assert.equal(calls.alerts, 1);
  assert.equal(calls.vehicles, 1);
  void map;
});

test('a throwing numbers step does not stop alert marks either', () => {
  const { calls, args } = settleArgs({ numbers: () => { throw new Error('boom'); } });
  const orig = console.warn; console.warn = () => {};
  try { assert.deepEqual(settleMarks({ ...mapWith([[90, 90, 120, 110]]), getZoom: () => 12 }, args), ['numbers']); } finally { console.warn = orig; }
  assert.equal(calls.alerts, 1);
});

test('at Union-sized crowds pins one and a half pins apart are fanned wider than before', () => {
  const four = ['a', 'b', 'c', 'd'].map((id, i) => train(id, 200 + i * 8, 300));
  spreadTrains(trainMap(), four);
  const at = four.map((f) => [200 + f.properties.spread[0], 300 + f.properties.spread[1]]);
  for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) assert.ok(Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1]) >= 40, `${i},${j}`);
});

test('a fanned or lone off-track train keeps its off-track flag (it stays dimmed)', () => {
  const lone = { properties: { mode: 'rail', id: 'z', off: true }, geometry: { coordinates: [50, 50] } };
  const pair = [{ properties: { mode: 'rail', id: 'p', off: true }, geometry: { coordinates: [200, 300] } }, train('q', 205, 300)];
  spreadTrains(trainMap(), [lone, ...pair]);
  spreadTrains(trainMap(), [lone, ...pair]);
  assert.equal(lone.properties.off, true);
  assert.equal(pair[0].properties.off, true);
  assert.ok(Array.isArray(pair[0].properties.spread));
});

test('a turned pin lands where its letter is: the layer turns the offset by the bearing, so it is stored turned back', () => {
  const stack = [30, 120, 250, 300].map((b, i) => ({ properties: { mode: 'rail', id: `t${i}`, bearing: b }, geometry: { coordinates: [200, 300] } }));
  spreadTrains(trainMap(), stack);
  const { icon, text } = trainScale(11);
  for (const { properties: p } of stack) {
    const th = (p.bearing * Math.PI) / 180;
    const shown = [p.spread[0] * Math.cos(th) - p.spread[1] * Math.sin(th), p.spread[0] * Math.sin(th) + p.spread[1] * Math.cos(th)]; // what the layer draws
    assert.ok(Math.abs(shown[0] * icon - p.toff[0] * text) < 0.6 * icon && Math.abs(shown[1] * icon - p.toff[1] * text) < 0.6 * icon, 'pin and letter share a spot');
  }
});

test('pins of neighbouring groups never sit within a pin of each other, and a lone train keeps its place', () => {
  const stack = (id, x, n) => Array.from({ length: n }, (_, i) => train(`${id}${i}`, x, 300));
  const all = [...stack('a', 200, 6), ...stack('b', 235, 6), train('solo', 217, 345)];
  spreadTrains(trainMap(), all);
  const at = all.map((f) => [f.geometry.coordinates[0] + (f.properties.spread?.[0] ?? 0), f.geometry.coordinates[1] + (f.properties.spread?.[1] ?? 0)]);
  for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) assert.ok(Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1]) >= 40, `${i},${j}`);
  assert.equal(all[12].properties.spread, undefined);
});
