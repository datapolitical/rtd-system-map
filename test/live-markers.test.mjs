import test from 'node:test';
import assert from 'node:assert/strict';
import { contrast, readableFill, inkOn, shortRoute, decorateVehicles, chooseTexts, WHITE_TEXT, LIVE_TEXT } from '../public/js/live-markers.js';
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

// #920: a pile of Live vehicles keeps every body and point; only the route text drops.
test('in a pile the topmost capsule keeps its text and the ones under it drop only their text', () => {
  const items = [
    { id: 'south', x: 100, y: 100, hw: 24, hh: 10, tw: 20, th: 12, order: 10 }, // drawn last: on top
    { id: 'middle', x: 108, y: 98, hw: 24, hh: 10, tw: 20, th: 12, order: 5 },
    { id: 'north', x: 96, y: 102, hw: 24, hh: 10, tw: 20, th: 12, order: 1 },
    { id: 'far', x: 300, y: 300, hw: 24, hh: 10, tw: 20, th: 12, order: 0 },
  ];
  assert.deepEqual([...chooseTexts(items)].sort((a, b) => a - b), [0, 3], 'the top of the pile and the lone capsule keep text');
});

test('a capsule whose text is covered by a higher body drops it even when the texts do not meet', () => {
  const items = [
    { id: 'top', x: 100, y: 100, hw: 40, hh: 10, tw: 4, th: 12, order: 2 }, // a wide body, a tiny text
    { id: 'under', x: 128, y: 100, hw: 10, hh: 10, tw: 20, th: 12, order: 1 }, // its text sits under the wide body
  ];
  assert.deepEqual([...chooseTexts(items)], [0]);
});

test('a chain keeps text wherever it still has room, not one label per whole pile', () => {
  const items = Array.from({ length: 6 }, (_, i) => ({ id: String(i), x: 100 + i * 40, y: 100, hw: 22, hh: 10, tw: 16, th: 12, order: 10 - i }));
  const keep = [...chooseTexts(items)];
  assert.ok(keep.length >= 3, `kept ${keep.length} of 6 spaced capsules`);
  for (let a = 0; a < keep.length; a++) for (let b = a + 1; b < keep.length; b++) {
    const [p, q] = [items[keep[a]], items[keep[b]]];
    assert.ok(Math.abs(p.x - q.x) >= 17, `${p.id} and ${q.id} texts do not overlap`);
  }
});

test('equal draw orders resolve the same way every time', () => {
  const items = [
    { id: 'b', x: 100, y: 100, hw: 20, hh: 10, tw: 20, th: 12, order: 1 },
    { id: 'a', x: 100, y: 100, hw: 20, hh: 10, tw: 20, th: 12, order: 1 },
  ];
  const kept = (list) => [...chooseTexts(list)].map((i) => list[i].id);
  assert.deepEqual(kept(items), kept([...items].reverse()));
  assert.deepEqual(kept(items), ['a'], 'the id breaks the tie');
});
