// #418, #422: names, line badges and vehicle marks. A vehicle is drawn at its reported place and heading, always;
// only text moves or drops. Names and badges are never covered by a vehicle's mark, number or an alert mark.
import test from 'node:test';
import assert from 'node:assert/strict';
import { labelLayerIds, placeNumbers, isBadgeDisc } from '../public/js/live-numbers.js';
import { nameLayerIds, placeAlerts, settleMarks } from '../public/js/live-places.js';
import { vehicleFeatures } from '../public/js/live-state.js';
import { vehicleLayers, goLayers } from '../public/js/live.js';
import { bubbleData, sizeMarkers } from '../public/js/go.js';
import { trackIndex } from '../public/js/track.js';

const meets = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
// A sheet that draws its line badges as a circle (`letter-disc`) with a smaller letter on it.
const style = { layers: [
  { id: 'name', type: 'symbol', layout: { 'text-field': 'x' } },
  { id: 'letter-disc-14', type: 'circle' },
  { id: 'letter-14', type: 'symbol', layout: { 'text-field': 'x' } },
  { id: 'stop-14', type: 'circle' },
] };

test('a line badge\'s disc counts as a label: marks and numbers keep off it', () => {
  assert.equal(isBadgeDisc(style.layers[1]), true);
  assert.equal(isBadgeDisc(style.layers[3]), false, 'other circles are not badges');
  assert.ok(labelLayerIds(style).includes('letter-disc-14'));
  assert.ok(nameLayerIds(style).includes('letter-disc-14'));
  assert.ok(!labelLayerIds(style).includes('stop-14'));
});

// The renderer answers a box query only for layers asked about: a disc not in the list is invisible to the placement.
const mapWithDisc = (disc) => ({
  getStyle: () => style,
  getCanvas: () => ({ clientWidth: 390, clientHeight: 844 }),
  project: ([x, y]) => ({ x, y }),
  queryRenderedFeatures: ([[x0, y0], [x1, y1]], { layers }) => (layers.includes('letter-disc-14') && meets([x0, y0, x1, y1], disc) ? [{}] : []),
});

test('an alert mark moves off a badge disc (it sat on the A/B/G badges)', () => {
  const disc = [88, 88, 112, 112];
  const f = { properties: { kind: 'closed' }, geometry: { coordinates: [100, 100] } };
  assert.equal(placeAlerts(mapWithDisc(disc), [f]), 1);
  const [ox, oy] = f.properties.off;
  assert.equal(meets([100 + ox - 9, 100 + oy - 9, 100 + ox + 9, 100 + oy + 9], disc), false);
  assert.equal(f.properties.hide, false);
});

test('a faded-out badge disc is not a label', () => {
  assert.equal(isBadgeDisc({ id: 'letter-disc-14', type: 'circle', paint: { 'circle-opacity': 0 } }), false);
});

test('a bus number takes a side that misses a badge disc', () => {
  const disc = [100, 108, 124, 132]; // under the pin
  const f = { properties: { mode: 'bus', route: '19' }, geometry: { coordinates: [100, 100] } };
  placeNumbers(mapWithDisc(disc), [f], 6);
  assert.notEqual(f.properties.side, 'b');
});

test('Live and Go vehicles always draw at their place; only Go bodies stop reserving name space (#496)', () => {
  for (const [go, layers] of [[false, vehicleLayers()], [true, goLayers(true)]]) {
    for (const l of layers) {
      assert.equal(l.layout['icon-allow-overlap'], true, `${l.id} always draws, at the true place`);
      const tip = /tip/.test(l.id);
      assert.equal(l.layout['icon-ignore-placement'], go || tip, `${l.id}: only Go bodies stop reserving name space`);
    }
  }
  assert.ok(vehicleLayers().every((l) => !l.layout['text-field']), 'no text beside a vehicle to move: it is in the capsule');
  assert.equal(goLayers().find((l) => l.id === 'live-go-pill').layout['icon-ignore-placement'], false, 'empty Go layer keeps its original value outside Go');
});

const at = 1_800_000_000;
test('buses, trains and Go pills are drawn at their reported coordinates, whatever the placement does with text', () => {
  const rows = [['a', '83L', 'trip', 0, -104.99, 39.75, 90, at], ['b', '15', 'trip2', 0, -104.98, 39.76, 10, at]];
  // Two trains on one spot (a station's platforms) stay on it: nothing fans them apart (#426).
  rows.push(['t1', 'W', 'trip3', 0, -105.0, 39.753, 45, at], ['t2', 'A', 'trip4', 0, -105.0, 39.753, 90, at]);
  const routes = new Map([['83L', { mode: 'bus' }], ['15', { mode: 'bus' }], ['W', { mode: 'rail' }], ['A', { mode: 'rail' }]]);
  const feats = vehicleFeatures({ v: 2, kind: 'snapshot', at: at * 1000, vehicles: { at, list: rows } }, routes, {}, trackIndex([]));
  const before = feats.map((f) => JSON.stringify(f.geometry.coordinates));
  assert.deepEqual(feats.map((f) => f.geometry.coordinates), rows.map((r) => [r[4], r[5]]));
  const alertData = { features: [{ properties: { kind: 'closed' }, geometry: { coordinates: [100, 100] } }] };
  const map = { ...mapWithDisc([0, 0, 800, 800]), getZoom: () => 16 };
  settleMarks(map, { positions: { features: feats }, alertData, setVehicles() {}, setAlerts() {}, trainsFrom: 9.75, numbersFrom: 12, numbers: placeNumbers });
  assert.deepEqual(feats.map((f) => JSON.stringify(f.geometry.coordinates)), before, 'text placement never moves a vehicle');
  const go = bubbleData(sizeMarkers([{ id: 'a', route: '83L', at: [-104.99, 39.75], bearing: 90, minutes: 1, dist: 100 }]));
  assert.ok(feats.filter((f) => f.properties.mode === 'rail').length === 2 && feats.every((f) => f.properties.spread === undefined && f.properties.toff === undefined), 'no train is offset');
  assert.deepEqual(go.features[0].geometry.coordinates, [-104.99, 39.75], 'Go\'s pill sits on the reported place');
});

test('a capsule in a pile draws as a dot under one zoom expression (#920)', () => {
  for (const id of ['live-buses', 'live-trains']) {
    const l = vehicleLayers().find((x) => x.id === id);
    const image = JSON.stringify(l.layout['icon-image']), size = JSON.stringify(l.layout['icon-size']);
    assert.ok(image.includes('"plain"') && image.includes('"dot"'), `${id} chooses the dot for a plain badge`);
    assert.equal((size.match(/"zoom"/g) ?? []).length, 1, `${id} has one zoom subexpression: MapLibre rejects two`);
    assert.ok(size.includes('"plain"'), `${id} sizes the dot and the capsule from the same expression`);
  }
});

test('a train layer draws each capsule at its reported place: no offset (#426)', () => {
  const l = vehicleLayers('light').find((x) => x.id === 'live-trains');
  assert.equal(l.layout['icon-offset'], undefined);
  assert.equal(l.layout['text-offset'], undefined);
  assert.equal(l.layout['icon-allow-overlap'], true, 'the capsule always draws');
  assert.equal(l.layout['text-field'], undefined, 'its letter is part of the capsule image: they draw together');
});

test('a bus hall\'s name can stand at a corner of its hall when the four sides hold vehicles (Civic Center z16)', async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(new URL('../public/js/sheets/style.js', import.meta.url), 'utf8');
  const at = src.indexOf("layer('hall-label-var'");
  assert.ok(at > 0, 'the variable-anchor fallback layer exists');
  const anchors = src.slice(at, at + 900).match(/'text-variable-anchor': \[([^\]]*)\]/)?.[1] ?? '';
  for (const side of ['left', 'right', 'top', 'bottom', 'top-left', 'top-right', 'bottom-left', 'bottom-right']) assert.ok(anchors.includes(`'${side}'`), `hall name may stand ${side}`);
  // A hall with a baked anchor (#331) is drawn at that one planned place instead.
  const bakedAt = src.indexOf("layer('hall-label'");
  assert.ok(src.slice(bakedAt, bakedAt + 700).includes("'text-anchor': ['get', 'anchor']"), 'baked halls read their planned anchor');
  assert.ok(src.slice(bakedAt, bakedAt + 700).includes("['has', 'anchor']"), 'baked layer only takes halls carrying an anchor');
});
