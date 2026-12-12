import test from 'node:test';
import assert from 'node:assert/strict';
import { markerChoice, markerLayers, drawBanner, BANNER } from '../public/js/live-markers.js';

test('?marker= picks a candidate; anything else is today\'s look', () => {
  assert.equal(markerChoice('https://x.test/?marker=12'), '12');
  assert.equal(markerChoice('https://x.test/?live&marker=15#a'), '15');
  assert.equal(markerChoice('https://x.test/?marker=7'), null);
  assert.equal(markerChoice('https://x.test/'), null);
});

test('the number is the marker\'s own upright text, anchored on the turning icon', () => {
  for (const choice of ['12', '15']) {
    const [dots, pins] = markerLayers(choice, { ground: '#fff' }, { 'icon-rotate': ['get', 'bearing'], 'icon-rotation-alignment': 'map' }, 1);
    assert.ok(JSON.stringify(pins.layout['icon-image']).includes(`"live-bus-m${choice}"`));
    assert.deepEqual(pins.layout['icon-rotate'], ['get', 'bearing']);
    assert.equal(pins.layout['text-rotation-alignment'], 'viewport', 'the number never turns');
    assert.ok(JSON.stringify(pins.layout['text-field']).includes('["get","route"]'));
    assert.equal(dots.layout['text-field'], undefined, 'no number below the numbers zoom');
  }
});

test('the banner is drawn about its body centre so the number stays on the body when turned', () => {
  const calls = [];
  const ctx = new Proxy({ getImageData: () => ({}) }, { get: (t, k) => (k in t ? t[k] : (...a) => calls.push([k, a])), set: () => true });
  drawBanner('#000', '#fff', BANNER, (w, h) => ({ width: w, height: h, getContext: () => ctx }));
  const moves = calls.filter(([k]) => k === 'moveTo' || k === 'lineTo').flatMap(([, a]) => a);
  const xs = calls.filter(([k]) => k === 'lineTo' || k === 'moveTo').map(([, a]) => a[0]);
  assert.equal(Math.min(...xs) + Math.max(...xs), BANNER.box, 'symmetric across the heading');
  assert.ok(moves.length > 0);
});

test('3-4 character numbers get a larger body; word routes carry no number inside', () => {
  const [, pins] = markerLayers('12', { ground: '#fff' }, {}, 1);
  assert.equal(pins.layout['icon-image'][0], 'case');
  assert.ok(pins.layout['icon-image'].includes('live-bus-m12-wide'));
  assert.equal(pins.layout['text-field'][0], 'case');
  assert.equal(pins.layout['text-field'][2], '');
});
