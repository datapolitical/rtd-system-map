import test from 'node:test';
import assert from 'node:assert/strict';
import { createExpression, validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { liveRouteGroups } from '../scripts/tiles.mjs';
import { applyLiveNow, captureLiveNow, clearLiveNow, forgetLiveNow, liveGroupState } from '../public/js/live-now.js';
import { sheetStyle, TILE_LAYER } from '../public/js/sheets/style.js';

test('tile ids are unique and route membership covers every bus stroke, without changing geometry', () => {
  const f = (kind, routes, id) => ({ type: 'Feature', ...(id == null ? {} : { id }), properties: { kind, routes }, geometry: { type: 'LineString', coordinates: [[-105, 40], [-105.01, 40.01]] } });
  const data = { type: 'FeatureCollection', features: [f('bus', 'x, y'), f('bus', 'x, y'), f('bus-pair', 'z', 0), f('rail', undefined)] };
  const before = structuredClone(data), groups = liveRouteGroups(data);
  assert.deepEqual(groups, [['x, y', [1, 2]], ['z', [0]]]);
  assert.equal(new Set(data.features.slice(0, 3).map((f) => f.id)).size, 3, 'one distinct id per stroke');
  for (let i = 0; i < data.features.length; i++) {
    assert.deepEqual(data.features[i].geometry, before.features[i].geometry);
    assert.deepEqual(data.features[i].properties, before.features[i].properties);
  }
  assert.deepEqual(data.features[3], before.features[3], 'unrelated features stay untouched');
  assert.deepEqual(liveRouteGroups(data), groups, 'rebuilding preserves ids');
});

test('a group uses its strongest running tier; idle known routes and unknown routes remain distinct', () => {
  const tiers = new Map([['x', { running: true, cls: 'c60' }], ['y', { running: true, cls: 'c10' }], ['z', { running: false, cls: 'none' }]]);
  assert.deepEqual(liveGroupState('x, y, missing', tiers), { liveKnown: true, liveIdle: false, liveClass: 'c10' });
  assert.deepEqual(liveGroupState('z, missing', tiers), { liveKnown: true, liveIdle: true, liveClass: '' });
  assert.deepEqual(liveGroupState('missing', tiers), { liveKnown: false, liveIdle: false, liveClass: '' });
});

function harness() {
  const style = sheetStyle('dark', [], [], { continuous: true });
  const states = new Map();
  let paints = 0, filters = 0, writes = [];
  const map = {
    getStyle: () => style,
    getLayer: (id) => style.layers.find((l) => l.id === id),
    getSource: (id) => style.sources[id],
    getPaintProperty(id, key) { return this.getLayer(id).paint?.[key]; },
    getFilter(id) { return this.getLayer(id).filter; },
    setPaintProperty(id, key, value) { paints++; const l = this.getLayer(id); l.paint = { ...l.paint, [key]: value }; },
    setFilter(id, value) { filters++; this.getLayer(id).filter = value; },
    setFeatureState(target, state) { assert.equal(target.sourceLayer, TILE_LAYER); const key = `${target.source}/${target.id}`; states.set(key, { ...states.get(key), ...state }); writes.push(key); },
    removeFeatureState(target, key) { delete states.get(`${target.source}/${target.id}`)?.[key]; },
  };
  return { map, style, states, counts: () => ({ paints, filters, writes: [...writes] }), reset: () => { paints = filters = 0; writes = []; } };
}

test('Go paint and later sheets cannot replace the pristine Network captures', () => {
  forgetLiveNow();
  const h = harness(), original = structuredClone(h.map.getLayer('bus-2'));
  captureLiveNow(h.map);
  h.map.setPaintProperty('bus-2', 'line-opacity', ['*', 0.45, original.paint['line-opacity'] ?? 1]);
  const late = { ...structuredClone(original), id: 'bus-99', paint: { 'line-width': 4, 'line-opacity': 0.7 } };
  h.style.layers.push(late);
  captureLiveNow(h.map); // later sheets arrive while the existing map is already quiet
  h.map.setPaintProperty(late.id, 'line-opacity', ['*', 0.45, 0.7]);
  applyLiveNow(h.map, new Map([['x', { running: true, cls: 'c30' }]]), new Map(), {});
  clearLiveNow(h.map);
  assert.deepEqual(h.map.getLayer('bus-2').paint['line-width'], original.paint['line-width']);
  assert.deepEqual(h.map.getLayer('bus-2').paint['line-opacity'], original.paint['line-opacity'] ?? 1, 'Go fade is not captured as the original');
  assert.equal(h.map.getLayer(late.id).paint['line-width'], 4);
  assert.equal(h.map.getLayer(late.id).paint['line-opacity'], 0.7, 'new sheet gets its own untouched paint back');
  forgetLiveNow();
});

test('a real tier change updates off-screen ids with zero paint or filter rewrites and clears only Live state', () => {
  forgetLiveNow();
  const h = harness(), source = 'sheet-2';
  const groups = { [source]: [['x', [1, 2]], ['x, y', [3]], ['y', [4]], ['missing', [5]]] };
  const tiers = new Map([['x', { running: true, cls: 'c10' }], ['y', { running: true, cls: 'c5' }]]);
  applyLiveNow(h.map, tiers, new Map(), groups);
  assert.ok(h.counts().paints > 0, 'first apply installs the fixed Live expressions');
  h.states.get(`${source}/1`).unrelated = 'kept';
  h.reset();
  // A different insertion order and phrase-only data cannot rewrite anything.
  applyLiveNow(h.map, new Map([['y', { ...tiers.get('y'), next: 300 }], ['x', { ...tiers.get('x'), wait: 10 }]]), new Map(), groups);
  assert.deepEqual(h.counts(), { paints: 0, filters: 0, writes: [] });
  tiers.set('x', { running: true, cls: 'c60' });
  applyLiveNow(h.map, tiers, new Map(), groups);
  assert.deepEqual(h.counts(), { paints: 0, filters: 0, writes: [`${source}/1`, `${source}/2`] }, 'shared street stays c5; both x strokes change even without loaded tiles');
  assert.equal(h.states.get(`${source}/2`).liveClass, 'c60');
  clearLiveNow(h.map);
  assert.deepEqual(h.states.get(`${source}/1`), { unrelated: 'kept' });
  for (const state of h.states.values()) assert.equal(state.liveClass, undefined);
});

test('state widths equal the previous route expressions across real style layers and zooms', () => {
  const tiers = new Map([['x', { running: true, cls: 'c60' }], ['y', { running: true, cls: 'c10' }], ['z', { running: false, cls: 'none' }]]);
  const old = harness(); forgetLiveNow(); applyLiveNow(old.map, tiers);
  const current = harness(); forgetLiveNow(); applyLiveNow(current.map, tiers, new Map(), {});
  assert.deepEqual(validateStyleMin(current.style), []);
  const ev = (expr, props, zoom, featureState) => {
    const result = createExpression(expr, 'layers[live-state-test].paint.line-width');
    assert.equal(result.result, 'success');
    const value = result.value.evaluate({ zoom }, { type: 2, properties: props }, featureState);
    assert.equal(typeof value, 'number');
    assert.ok(Number.isFinite(value));
    return value;
  };
  for (const layer of current.style.layers.filter((l) => /^(bus|pair)-/.test(l.id) && l.type === 'line')) {
    const before = old.map.getLayer(layer.id);
    for (const routes of ['x', 'y', 'z', 'missing', 'x, y', 'z, missing']) for (const zoom of [8.75, 10, 11, 12, 13, 14.5, 16]) {
      const props = { routes, cls: 'c15', xcls: 'c15', acls: 'c15', express: true };
      assert.equal(ev(layer.paint['line-width'], props, zoom, liveGroupState(routes, tiers)), ev(before.paint['line-width'], props, zoom, {}), `${layer.id} ${routes} z${zoom}`);
    }
  }
  forgetLiveNow();
});
