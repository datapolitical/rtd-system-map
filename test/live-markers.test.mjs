import test from 'node:test';
import assert from 'node:assert/strict';
import { contrast, readableFill, inkOn, shortRoute, decorateVehicles, WHITE_TEXT, LIVE_TEXT } from '../public/js/live-markers.js';
import { MARKER_TEXT } from '../public/js/go.js';
import { tipFor, pillEdge, tierOrder } from '../public/js/go.js';

test('a fill that white text cannot read on is darkened to 4.5:1; a readable one is left alone', () => {
  for (const light of ['#f2c94c', '#7fd1ff', '#ffd400', '#88cc88']) {
    assert.ok(contrast(light, '#ffffff') < WHITE_TEXT, `${light} is too light for white text to begin with`);
    assert.ok(contrast(readableFill(light), '#ffffff') >= WHITE_TEXT, `${light} -> ${readableFill(light)}`);
  }
  for (const ok of ['#1f6fd1', '#0b7a73', '#6a4fc2', '#a0527a', '#566474']) assert.equal(readableFill(ok), ok, `${ok} already reads`);
});

test('a light line colour keeps its own fill and takes dark text; every fill\'s text reads at 4.5:1', () => {
  for (const fill of ['#f2c94c', '#7fd1ff', '#1f6fd1', '#0b7a73', '#a0527a', '#2f7a96']) assert.ok(contrast(fill, inkOn(fill)) >= WHITE_TEXT, `${fill} with ${inkOn(fill)}`);
  assert.equal(inkOn('#1f6fd1'), '#ffffff');
  assert.notEqual(inkOn('#f2c94c'), '#ffffff');
});

test('a long route name shortens to its capitals (FreeMetroRide -> FMR); short ones stay', () => {
  assert.deepEqual(['0', '15L', '120X', 'FF1', 'FreeRide', 'MetroRide', 'FreeMetroRide', 'Skyline'].map(shortRoute), ['0', '15L', '120X', 'FF1', 'FR', 'MR', 'FMR', 'Skyl']);
});

test('a capsule point keeps its coordinates and bearing; only drawing properties are added', () => {
  const coords = [-104.99, 39.75];
  const data = { type: 'FeatureCollection', features: [
    { type: 'Feature', geometry: { type: 'Point', coordinates: coords }, properties: { id: 'a', route: '15L', mode: 'bus', bearing: 90 } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [-105, 39.753] }, properties: { id: 't', route: 'A', mode: 'rail', bearing: 210 } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [-105, 39.76] }, properties: { id: 'n', route: '9', mode: 'bus', bearing: 0, pill: 'stale' } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [-105, 39.77] }, properties: { id: 'f', route: 'FreeRide', mode: 'bus', bearing: 0 } },
  ] };
  const before = JSON.stringify(data.features.map((f) => [f.geometry, f.properties.bearing]));
  decorateVehicles(data, (r, text) => (r === '9' ? null : { name: `pill-${text}`, dot: `dot-${text}`, hw: 20, hh: 10 }), tipFor);
  assert.equal(JSON.stringify(data.features.map((f) => [f.geometry, f.properties.bearing])), before, 'position and bearing are exactly as reported');
  const [bus, rail, none, free] = data.features.map((f) => f.properties);
  assert.deepEqual([bus.pill, bus.dot, bus.text], ['pill-15L', 'dot-15L', '15L']);
  assert.deepEqual([rail.pill, rail.text], ['pill-A', 'A']);
  assert.equal(free.text, 'FR');
  assert.equal(none.pill, undefined, 'a route with no image yet is not given one');
  assert.equal(none.dot, undefined);
  // The pointer sits just past the capsule\'s measured edge on the reported bearing (here a 40 x 20 capsule heading east: 20 px).
  assert.ok(Math.abs(-bus.tipOff[1] * bus.tip - (pillEdge('15L', 90, LIVE_TEXT.bus, [20, 10]) + 3 * bus.tip)) < 1e-9);
  assert.deepEqual([bus.tipOffX, bus.tipOffY], bus.tipOff, 'the numeric offset properties the tip layers read (#475) match tipOff');
  assert.ok(-bus.tipOff[1] * bus.tip > 20 && -bus.tipOff[1] * bus.tip < 24);
  assert.ok(bus.z > rail.z, 'the bus is further south (39.75 < 39.753): it draws over');
});

test('a bus tier takes its colour slot from the data order, not a name', () => {
  assert.deepEqual(tierOrder([{ mode: 'bus', tier: 'b', wk: 30 }, { mode: 'bus', tier: 'a', wk: 10 }, { mode: 'rail', tier: 'z', wk: 1 }]), ['a', 'b']);
});

test('only a known reported heading gets a directional dot; an unknown heading keeps its plain body', () => {
  const data = { type: 'FeatureCollection', features: [
    { type: 'Feature', geometry: { type: 'Point', coordinates: [-105, 40] }, properties: { route: 'R', mode: 'bus', bearing: 0, headingKnown: true } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [-105.1, 40] }, properties: { route: 'R', mode: 'bus', bearing: 0, headingKnown: false, dotHeading: 'stale' } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [-105.2, 40] }, properties: { route: 'R', mode: 'bus', bearing: null } },
  ] };
  const before = JSON.stringify(data.features.map((f) => [f.geometry, f.properties.bearing]));
  decorateVehicles(data, () => ({ name: 'cap', dot: 'plain', dotHeading: 'heading', hw: 10, hh: 10 }), tipFor);
  assert.equal(JSON.stringify(data.features.map((f) => [f.geometry, f.properties.bearing])), before);
  assert.deepEqual(data.features.map((f) => f.properties.dot), ['plain', 'plain', 'plain']);
  assert.deepEqual(data.features.map((f) => f.properties.dotHeading), ['heading', undefined, undefined]);
});

test('Live and Go pills are one size for every vehicle (#535)', () => {
  assert.equal(LIVE_TEXT.bus, LIVE_TEXT.rail, 'a Live pill does not grow for rail');
  assert.equal(MARKER_TEXT.mine, MARKER_TEXT.rest); assert.equal(MARKER_TEXT.rest, MARKER_TEXT.other);
  assert.equal(MARKER_TEXT.mine, LIVE_TEXT.bus, 'Go and Live draw the same pill size');
});
