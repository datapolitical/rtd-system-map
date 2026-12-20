// #978: a theme switch recolours the style in place. The plan of that change is the part
// that can go wrong quietly (a layer left in the old theme, an add without its anchor),
// so it is checked here away from the map.
import test from 'node:test';
import assert from 'node:assert/strict';
import { themePlan, applyThemeOps } from '../public/js/sheets/theme-switch.js';

const layer = (id, paint, { drawing, layout } = {}) => ({
  id, type: 'line', source: 's', 'source-layer': 't', minzoom: 0, maxzoom: 24,
  ...(drawing === undefined ? {} : { metadata: { 'rtd:drawing': drawing } }),
  ...(paint ? { paint } : {}), ...(layout ? { layout } : {}),
});
const style = (layers, sources = { s: { type: 'vector', tiles: ['early://t'] } }) => ({ layers, sources, glyphs: 'early://g' });

test('the plan groups each changed layer under its drawing, shared layers apart', () => {
  const from = style([
    layer('ground', { 'background-color': '#fff' }),
    layer('rail-2', { 'line-color': '#111' }, { drawing: 2 }),
    layer('name-2', null, { drawing: 2, layout: { 'text-field': 'A' } }),
    layer('casing-2', { 'line-color': '#333' }, { drawing: 2 }),
  ]);
  const to = style([
    layer('ground', { 'background-color': '#000' }),
    layer('rail-2', { 'line-color': '#222' }, { drawing: 2 }),
    layer('name-2', null, { drawing: 2, layout: { 'text-field': 'B' } }),
    layer('extra-2', { 'line-color': '#444' }, { drawing: 2 }),
  ]);
  const plan = themePlan(from, to);
  assert.ok(plan);
  assert.deepEqual([...plan.groups.keys()], ['2', 'shared']);
  assert.deepEqual(plan.order, ['ground', 'rail-2', 'name-2', 'extra-2']);
  const kinds = plan.groups.get('2').map((o) => o.kind);
  assert.ok(kinds.includes('remove') && kinds.includes('add') && kinds.includes('paint') && kinds.includes('layout'));
  assert.deepEqual(plan.groups.get('shared').map((o) => [o.kind, o.id, o.name, o.value]), [['paint', 'ground', 'background-color', '#000']]);
});

test('a structural or source difference is handed back to setStyle', () => {
  const base = style([layer('ground', { 'background-color': '#fff' })]);
  const sourced = style([layer('ground', { 'background-color': '#000' })], { s: { type: 'vector', tiles: ['early://other'] } });
  assert.equal(themePlan(base, sourced), null);
  const typed = style([{ ...layer('ground', { 'background-color': '#000' }), type: 'fill' }]);
  assert.equal(themePlan(base, typed), null);
  assert.equal(themePlan(base, { ...style([layer('ground', { 'background-color': '#000' })]), glyphs: 'early://other' }), null);
});

test('applying the plan uses the map API without revalidating, and anchors added layers', () => {
  const calls = [];
  const layers = new Set(['ground', 'name-2']);
  const map = {
    getLayer: (id) => (layers.has(id) ? { id } : undefined),
    removeLayer: (id) => { layers.delete(id); calls.push(['remove', id]); },
    setPaintProperty: (...a) => calls.push(['paint', ...a]),
    setLayoutProperty: (...a) => calls.push(['layout', ...a]),
    setFilter: (...a) => calls.push(['filter', ...a]),
    _update: (force) => calls.push(['update', force]),
    style: { addLayer: (layer, before, options) => { layers.add(layer.id); calls.push(['add', layer.id, before, options.validate]); } },
  };
  const from = style([layer('ground', { 'background-color': '#fff' }), layer('rail-2', {}, { drawing: 2 }), layer('name-2', null, { drawing: 2, layout: { 'text-field': 'A' } })]);
  const to = style([layer('ground', { 'background-color': '#000' }), layer('rail-2', {}, { drawing: 2 }), layer('name-2', null, { drawing: 2, layout: { 'text-field': 'B' } }), layer('extra-2', {}, { drawing: 2 })]);
  const plan = themePlan(from, to);
  applyThemeOps(map, plan.groups.get('2'), plan.order);
  applyThemeOps(map, plan.groups.get('shared'), plan.order);
  assert.deepEqual(calls, [
    ['layout', 'name-2', 'text-field', 'B', { validate: false }],
    ['add', 'extra-2', undefined, false],
    ['update', true],
    ['paint', 'ground', 'background-color', '#000', { validate: false }],
  ]);
  // A layer that has gone since the plan was made is skipped, not thrown on.
  calls.length = 0;
  layers.delete('ground');
  applyThemeOps(map, plan.groups.get('shared'), plan.order);
  assert.deepEqual(calls, []);
});
