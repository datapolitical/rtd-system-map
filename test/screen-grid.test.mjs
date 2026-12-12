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
