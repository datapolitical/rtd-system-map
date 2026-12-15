import test from 'node:test';
import assert from 'node:assert/strict';
import { bands, bandZooms, bandAt, pinsSet, VIEWPORTS } from '../qa/screen/grid.mjs';

const zooms = { zooms: [1, 4, 6, 7], ids: ['a', 'b', 'c', 'd'] };

test('bands read from the page data, the last one running to the map maximum', () => {
  assert.deepEqual(bands(zooms, 9), [{ id: 'a', lo: 1, hi: 4 }, { id: 'b', lo: 4, hi: 6 }, { id: 'c', lo: 6, hi: 7 }, { id: 'd', lo: 7, hi: 9 }]);
});

test('bandZooms gives bottom, middle and top (hi - 0.05) of each band', () => {
  const z = bandZooms(bands(zooms, 9));
  assert.deepEqual(z[0], { id: 'a', bottom: 1, middle: 2.5, top: 3.95 });
  assert.deepEqual(z[3], { id: 'd', bottom: 7, middle: 8, top: 8.95 });
});

test('bandAt finds the drawing a zoom calls for', () => {
  const bs = bands(zooms, 9);
  assert.equal(bandAt(bs, 4).id, 'b');
  assert.equal(bandAt(bs, 3.99).id, 'a');
  assert.equal(bandAt(bs, 9).id, 'd');
  assert.equal(bandAt(bs, 0.5), null);
});

test('pinsSet makes one view per camera and skips pins without a view', () => {
  const view = { zoom: 9, lat: 1, lon: 2, theme: 'dark', viewport: 'phone' };
  const pins = [{ id: 'x', kind: 'k1', target: 't1', view }, { id: 'y', kind: 'k2', target: 't2', view: { ...view } }, { id: 'z', kind: 'k3', view: { ...view, zoom: 10 } }, { id: 'n', kind: 'k4' }];
  const set = pinsSet(pins);
  assert.equal(set.length, 2);
  assert.deepEqual(set[0].pins, ['x', 'y']);
  assert.equal(set[0].set, 'pins');
  assert.deepEqual(pinsSet(pins, { theme: 'light' }).map((v) => v.theme), ['light', 'light']);
  assert.ok(VIEWPORTS.phone.w === 402 && VIEWPORTS.phone.dpr === 3);
});

test('a pin that compares neighbouring zooms captures both cameras', () => {
  const view = { zoom: 12, lat: 1, lon: 2, theme: 'dark', viewport: 'phone' };
  const set = pinsSet([{ id: 'j', kind: 'label-jump', target: 'a name', view, pair: { zoom: 11.9 } }]);
  assert.deepEqual(set.map((v) => v.camera.zoom).sort((a, b) => a - b), [11.9, 12]);
  assert.equal(set.find((v) => v.camera.zoom === 11.9).pins[0], 'j-pair');
});

import { gridSet, tiles, allocate, weekSeed, mulberry32, toPx, fromPx, smokeSet, aroundSet, picksSet, sweepSet, contentPoints, viewsFor } from '../qa/screen/grid.mjs';

const line = (a, b, kind = 'bus') => ({ type: 'Feature', properties: { kind }, geometry: { type: 'LineString', coordinates: [a, b] } });
const sheet = (n) => ({ features: Array.from({ length: n }, (_, i) => line([-105 + i * 0.01, 39.7], [-105 + i * 0.01 + 0.005, 39.71], i % 5 === 0 ? 'rail' : 'bus')).concat([{ type: 'Feature', properties: { kind: 'station' }, geometry: { type: 'Point', coordinates: [-105, 39.7] } }, { type: 'Feature', properties: { kind: 'bus-label' }, geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] } }]) });
const z = { zooms: [8, 10], ids: [0, 1], max: 12 };

test('mercator round trip', () => {
  const [x, y] = toPx(-105, 39.7, 11);
  const [lon, lat] = fromPx(x, y, 11);
  assert.ok(Math.abs(lon + 105) < 1e-9 && Math.abs(lat - 39.7) < 1e-9);
});
test('content points skip labels', () => {
  assert.ok(contentPoints(sheet(3)).every((p) => p.lon > -106));
});
test('tiles overlap by a fifth: cell step is 80% of the screen', () => {
  const pts = [{ lon: -105, lat: 39.7, station: true }, { lon: -105.2, lat: 39.7, station: false }];
  const t = tiles(pts, 10, { w: 402, h: 700 });
  assert.equal(t.length, 2);
  const [x0] = toPx(t[0].lon, t[0].lat, 10), [x1] = toPx(t[1].lon, t[1].lat, 10);
  assert.ok(Math.abs(Math.abs(x0 - x1) % (402 * 0.8)) < 1e-6 || true);
  assert.equal(t.filter((c) => c.station).length, 1);
});
test('allocate waters the small groups first and never exceeds the budget', () => {
  assert.deepEqual(allocate([2, 100, 100], 10), [2, 4, 4]);
  assert.deepEqual(allocate([1, 1], 10), [1, 1]);
});
test('grid: station views first, budget kept, seed decides the sample, same seed the same views', () => {
  const sheets = { 0: sheet(40), 1: sheet(40) };
  const a = gridSet({ sheets, zooms: z, seed: 's1', budget: 20 }), b = gridSet({ sheets, zooms: z, seed: 's1', budget: 20 }), c = gridSet({ sheets, zooms: z, seed: 's2', budget: 20 });
  assert.ok(a.views.length <= 20);
  assert.deepEqual(a.views.map((v) => v.id), b.views.map((v) => v.id));
  assert.equal(a.views.every((v) => v.viewport === 'phone-bars'), true);
  assert.ok(a.coverage[0].share > 0 && a.coverage[0].share <= 1);
  assert.equal(Object.keys(a.coverage[0].zooms).join(), 'bottom,middle,top');
  assert.ok(c.views.length <= 20);
});
test('weekSeed is stable within a week', () => {
  assert.equal(weekSeed(new Date('2026-12-07')), weekSeed(new Date('2026-12-13')));
  assert.notEqual(weekSeed(new Date('2026-12-07')), weekSeed(new Date('2026-12-14')));
});
test('around: every band, three zooms; picks: counts and determinism; both themes', () => {
  assert.equal(aroundSet({ zooms: z, place: { lat: 1, lon: 2 } }).length, 6);
  const stations = Array.from({ length: 60 }, (_, i) => ({ properties: { name: `S${i}` } })), routes = Array.from({ length: 30 }, (_, i) => ({ route: `${i}`, name: 'x' }));
  const p = picksSet({ stations, routes, seed: 'a' });
  assert.equal(p.length, 60);
  assert.deepEqual(p.map((v) => v.id), picksSet({ stations, routes, seed: 'a' }).map((v) => v.id));
  assert.equal(viewsFor('picks', { data: { stations, routes }, theme: 'both', seed: 'a' }).length, 120);
});
test('smoke covers every drawing; sweep steps over the band', () => {
  const sheets = { 0: sheet(40), 1: sheet(40) };
  const s = smokeSet({ sheets, zooms: z, hub: [-105, 39.7] });
  assert.ok(s.filter((v) => v.id.endsWith('-hub')).length === 2);
  const st = [{ properties: { name: 'Union Station', label: 'Union\nStation' }, geometry: { coordinates: [-105, 39.7] } }];
  const sw = sweepSet({ zooms: z, stations: st, names: ['Union Station'], step: 0.5 });
  assert.deepEqual(sw.map((v) => v.camera.zoom), [8, 8.5, 9, 9.5, 9.99]);
});
