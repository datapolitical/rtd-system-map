// #331 stage 2: the renderer consumes the basenames plan's baked side.
// A place whose tile carries a non-centre `side` stands at that one planned
// place (`place-<n>-planned`, the hall-anchor pattern of #762); every other
// place — no baked side, or the baked `center` every planned place carries
// today — keeps the fallback layer's drawing exactly, so nothing moves
// until the plan records a side.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sheetStyle } from '../public/js/sheets/style.js';

const layers = () => sheetStyle('light', [], [], { continuous: true }).layers;
const find = (id) => layers().find((l) => l.id === id);

test('a place with a baked non-centre side stands at that planned side', () => {
  for (const n of [1, 2.5, 3, 4]) {
    const planned = find(`place-${n}-planned`);
    assert.ok(planned, `drawing ${n} has a planned place layer`);
    assert.equal(planned['source-layer'], 'place');
    assert.deepEqual(planned.layout['text-anchor'], ['get', 'side'], `drawing ${n}: the baked side is the anchor`);
    assert.equal(planned.layout['text-variable-anchor'], undefined, `drawing ${n}: no re-deciding at draw time`);
    const f = JSON.stringify(planned.filter);
    assert.ok(f.includes('"has","side"'), `drawing ${n}: only places carrying a baked side`);
    assert.ok(f.includes('"!="') && f.includes('"center"'), `drawing ${n}: a baked centre stays on the fallback`);
    assert.ok(f.includes('"class"'), `drawing ${n}: same class filter as the fallback`);
  }
});

test('the fallback place layer excludes planned sides and keeps today\'s anchors', () => {
  const whole = find('place-0');
  const f = JSON.stringify(whole.filter);
  assert.ok(f.includes('"any"') && f.includes('"center"'), 'fallback takes unbaked and centre-baked places');
  assert.ok(Array.isArray(whole.layout['text-variable-anchor']), 'whole district: variable anchors as today');
  assert.ok(whole.layout['text-variable-anchor'].includes('center'));
  const near = find('place-1');
  assert.equal(near.layout['text-anchor'], 'center', 'closer city drawings: centred as today');
  // Planned and fallback share the rest of the drawing: same lettering, same paint.
  for (const n of [0, 1]) {
    const p = find(`place-${n}-planned`), b = find(`place-${n}`);
    assert.deepEqual(p.layout['text-field'], b.layout['text-field']);
    assert.deepEqual(p.layout['text-size'], b.layout['text-size']);
    assert.deepEqual(p.layout['symbol-sort-key'], b.layout['symbol-sort-key']);
    assert.deepEqual(p.paint, b.paint);
    const pf = JSON.stringify(p.filter), bf = JSON.stringify(b.filter);
    assert.ok(pf.includes('"literal"') && bf.includes('"literal"'), `drawing ${n}: both layers letter the same classes`);
  }
});

test('the planned layer is placed before the fallback, so a planned name claims its room first', () => {
  const ids = layers().map((l) => l.id);
  assert.ok(ids.indexOf('place-0-planned') < ids.indexOf('place-0'));
  assert.ok(ids.indexOf('place-3-planned') < ids.indexOf('place-3'));
});
