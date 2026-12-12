import test from 'node:test';
import assert from 'node:assert/strict';
import { contrast, readableFill, decorateVehicles, WHITE_TEXT, LIVE_TEXT } from '../public/js/live-markers.js';
import { tipFor, pillEdge, tierOrder } from '../public/js/go.js';

test('a fill that white text cannot read on is darkened to 4.5:1; a readable one is left alone', () => {
  for (const light of ['#f2c94c', '#7fd1ff', '#ffd400', '#88cc88']) {
    assert.ok(contrast(light, '#ffffff') < WHITE_TEXT, `${light} is too light for white text to begin with`);
    assert.ok(contrast(readableFill(light), '#ffffff') >= WHITE_TEXT, `${light} -> ${readableFill(light)}`);
  }
  for (const ok of ['#1f6fd1', '#0b7a73', '#6a4fc2', '#a0527a', '#566474']) assert.equal(readableFill(ok), ok, `${ok} already reads`);
});

test('a capsule point keeps its coordinates and bearing; only drawing properties are added', () => {
  const coords = [-104.99, 39.75];
  const data = { type: 'FeatureCollection', features: [
    { type: 'Feature', geometry: { type: 'Point', coordinates: coords }, properties: { id: 'a', route: '15L', mode: 'bus', bearing: 90 } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [-105, 39.753] }, properties: { id: 't', route: 'A', mode: 'rail', bearing: 210 } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [-105, 39.76] }, properties: { id: 'n', route: '9', mode: 'bus', bearing: 0, pill: 'stale' } },
  ] };
  const before = JSON.stringify(data.features.map((f) => [f.geometry, f.properties.bearing]));
  decorateVehicles(data, (r) => (r === '9' ? null : `pill-${r}`), tipFor);
  assert.equal(JSON.stringify(data.features.map((f) => [f.geometry, f.properties.bearing])), before, 'position and bearing are exactly as reported');
  const [bus, rail, none] = data.features.map((f) => f.properties);
  assert.deepEqual([bus.pill, bus.text, bus.size], ['pill-15L', '15L', LIVE_TEXT.bus]);
  assert.deepEqual([rail.pill, rail.text, rail.size], ['pill-A', 'A', LIVE_TEXT.rail]);
  assert.equal(none.pill, undefined, 'a route with no image yet is not given one');
  // The pointer sits just past the capsule's edge on the reported bearing, and the text is the route itself (never rotated: see the layer tests).
  assert.ok(Math.abs(-bus.tipOff[1] * bus.tip - (pillEdge('15L', 90, LIVE_TEXT.bus) + 3 * bus.tip)) < 1e-9);
  assert.ok(-bus.tipOff[1] * bus.tip > -rail.tipOff[1] * rail.tip * 0.5);
});

test('a bus tier takes its colour slot from the data order, not a name', () => {
  assert.deepEqual(tierOrder([{ mode: 'bus', tier: 'b', wk: 30 }, { mode: 'bus', tier: 'a', wk: 10 }, { mode: 'rail', tier: 'z', wk: 1 }]), ['a', 'b']);
});
