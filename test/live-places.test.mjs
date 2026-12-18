// #366: Live's alert marks never sit on a name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { candidates, chooseOffset, boxAt, HALF, AIR, HOME, TAG, nameLayerIds, placeAlerts, settleMarks, settleText, VEHICLE_LAYERS } from '../public/js/live-places.js';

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
  for (const o of tried.slice(0, tried.findIndex((t) => t[0] === off[0] && t[1] === off[1]))) assert.ok(meets(boxAt(100, 100, o, HALF.closed + AIR), name), `${o} was clear but passed over`);
  assert.ok(dist(off) <= 40);
});

test('a mark never even touches a name it could sit flush against (#445)', () => {
  // The closed mark's home box ends at x=119; a name starting there is touched, not met.
  const name = [119, 70, 200, 110];
  assert.equal(meets(boxAt(100, 100, HOME.closed, HALF.closed), name), false, 'flush at home, by the old test');
  const off = chooseOffset(100, 100, 'closed', (b) => meets(b, name));
  assert.ok(off);
  assert.notDeepEqual(off, HOME.closed);
  assert.equal(meets(boxAt(100, 100, off, HALF.closed + AIR), name), false);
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

test('installed name-layer ids preserve alert placement without serializing the style again', () => {
  const features = () => [{ properties: { kind: 'closed' }, geometry: { coordinates: [100, 100] } }];
  const expected = features(), actual = features(), names = [[104, 80, 200, 100]];
  placeAlerts(mapWith(names), expected);
  const map = mapWith(names), read = map.getStyle;
  let reads = 0;
  map.getStyle = () => { reads++; return read(); };
  placeAlerts(map, actual, { layers: ['names'] });
  assert.deepEqual(actual, expected, 'same name collision, offset and visibility');
  assert.equal(reads, 0, 'cached names avoid a full-style read after every vehicle update');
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

const train = (id, x, y) => ({ properties: { mode: 'rail', id }, geometry: { coordinates: [x, y] } });

// A failing step must never stop alert marks from stepping off names (#366: a throw in the idle step once left them on names).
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

test('alert placement runs when nothing throws and no vehicle is touched', () => {
  const { calls, map, args } = settleArgs();
  const real = mapWith([[90, 90, 120, 110]]);
  const failed = settleMarks({ ...real, getZoom: () => 12 }, args);
  assert.deepEqual(failed, []);
  assert.equal(calls.alerts, 1);
  assert.equal(calls.vehicles, 0, 'the idle step moves no vehicle');
  void map;
});

test('numbers are not placed at idle (#485): no layer draws the side they would take', () => {
  let ran = 0;
  const { calls, args } = settleArgs({ numbers: () => { ran++; throw new Error('boom'); } });
  assert.deepEqual(settleMarks({ ...mapWith([[90, 90, 120, 110]]), getZoom: () => 12 }, args), []);
  assert.equal(ran, 0, 'the idle step does not run number placement');
  assert.equal(calls.alerts, 1, 'alert marks still settle');
});


test('an alert mark steps off a train capsule, not only off names (#366)', () => {
  const queries = [];
  const trainBox = [101, 81, 129, 109]; // where the train's letter capsule sits, over the X home corner
  const map = {
    getCanvas: () => ({ clientWidth: 390, clientHeight: 844 }),
    getLayer: (id) => id === 'names' || VEHICLE_LAYERS.includes(id),
    project: ([x, y]) => ({ x, y }),
    queryRenderedFeatures: ([[x0, y0], [x1, y1]], opts) => {
      queries.push(opts.layers);
      const box = [x0, y0, x1, y1];
      if (opts.layers.includes('live-trains') && meets(box, trainBox)) return [{}];
      return [];
    },
  };
  const [f] = [{ properties: { kind: 'closed' }, geometry: { coordinates: [100, 100] } }];
  placeAlerts(map, [f], { layers: ['names'] });
  assert.ok(queries.flat().includes('live-trains'), 'placement checks vehicle layers');
  assert.equal(meets(boxAt(100, 100, f.properties.off, HALF.closed), trainBox), false);
});

// #920: in a Live pile the route text drops; the vehicle's body, size and point never do.
const capsule = (id, x, y, order) => ({ properties: { id, pill: `cap-${id}`, dot: `dot-${id}`, z: order, box: [24, 10, 20, 12] }, geometry: { coordinates: [x, y] } });
const textMap = () => ({ getCanvas: () => ({ clientWidth: 390, clientHeight: 844 }), project: ([x, y]) => ({ x, y }) });

test('settleText marks the capsules under a pile, keeping every vehicle and point', () => {
  const features = [capsule('top', 100, 100, 9), capsule('under', 108, 98, 3), capsule('far', 300, 300, 1)];
  const before = features.map((f) => JSON.stringify(f.geometry.coordinates));
  assert.equal(settleText(textMap(), features), 1);
  assert.deepEqual(features.map((f) => f.properties.plain), [undefined, true, undefined]);
  assert.deepEqual(features.map((f) => f.properties.pill), ['cap-top', 'cap-under', 'cap-far'], 'every capsule keeps its own body and route image');
  assert.deepEqual(features.map((f) => JSON.stringify(f.geometry.coordinates)), before, 'no vehicle moves');
  assert.equal(settleText(textMap(), features), 0, 'a second pass over the same view changes nothing');
});

test('settleText leaves an off-screen capsule and one with no capsule alone', () => {
  const off = capsule('off', 5000, 5000, 9);
  const dot = { properties: { id: 'dot', z: 1 }, geometry: { coordinates: [100, 100] } };
  assert.equal(settleText(textMap(), [off, dot]), 0);
  assert.equal(off.properties.plain, undefined);
  assert.equal(dot.properties.plain, undefined);
});
