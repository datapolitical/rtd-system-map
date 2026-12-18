// The handoff program prewarm (#885): which shader variants a layer draws with, and that
// the planner links the deepest handoff's missing programs ahead of the pinch, once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DRAWINGS } from '../public/js/sheets/style.js';
import { prewarmPrograms, variantsOf } from '../public/js/sheets/programs.js';

const layer = (id, type, { layout = {}, paint = {} } = {}) => ({
  id, type, source: 'sheet-test',
  layout: { get: (name) => layout[name] },
  paint: { get: (name) => paint[name] },
});

test('a layer names the shader variants it can draw with', () => {
  assert.deepEqual(variantsOf(layer('dot-4', 'circle')), [{ name: 'circle', props: 'paint' }]);
  assert.deepEqual(variantsOf(layer('road-4', 'line')), [{ name: 'line', props: 'paint' }]);
  assert.deepEqual(variantsOf(layer('dash-4', 'line', { paint: { 'line-dasharray': { constantOr: () => [2, 1] } } })),
    [{ name: 'lineSDF', props: 'paint' }]);
  assert.deepEqual(variantsOf(layer('pattern-4', 'line', { paint: { 'line-pattern': { constantOr: () => 'p' } } })),
    [{ name: 'linePattern', props: 'paint' }]);
  assert.deepEqual(variantsOf(layer('name-4', 'symbol', { layout: { 'text-field': {} } })),
    [{ name: 'symbolSDF', props: 'text' }]);
  assert.deepEqual(variantsOf(layer('mark-4', 'symbol', { layout: { 'icon-image': {} } })),
    [{ name: 'symbolIcon', props: 'icon' }, { name: 'symbolSDF', props: 'icon' }]);
  assert.deepEqual(variantsOf(layer('both-4', 'symbol', { layout: { 'text-field': {}, 'icon-image': {}, 'icon-text-fit': 'stretch' } })),
    [{ name: 'symbolTextAndIcon', props: 'text' }, { name: 'symbolIcon', props: 'icon' }, { name: 'symbolSDF', props: 'icon' }]);
});

// A MapLibre stand-in with just what the prewarm reaches into.
function fakeMap(layers, { moving = false } = {}) {
  const calls = [];
  const config = (layer, filter, at) => ({
    cacheKey: `/${layer.id}${filter ? `/${filter('text') ? 'x' : ''}` : ''}`,
    at,
  });
  class FakeConfigurations {
    constructor(list, zoom, filter) { this.at = zoom; this.configs = Object.fromEntries(list.map((l) => [l.id, config(l, filter, zoom)])); }
    get(id) { return this.configs[id]; }
  }
  const map = {
    style: {
      _layers: layers,
      tileManagers: { 'sheet-test': { id: 'sheet-test', getIds: () => [1], getTileByID: () => ({ getBucket: () => ({ programConfigurations: new FakeConfigurations([]) }) }) } },
      projection: { shaderVariantName: 'mercator', shaderDefine: '#define PROJECTION_MERCATOR', shaderPreludeCode: {} },
    },
    painter: {
      programCache: {
        programs: {},
        getProgram(variant) {
          calls.push({ name: variant.name, key: variant.name + variant.programConfiguration.cacheKey + '/mercator', layer: variant.programConfiguration.cacheKey.split('/')[1], at: variant.programConfiguration.at });
          this.programs[variant.name + variant.programConfiguration.cacheKey + '/mercator'] = variant;
        },
      },
    },
    isMoving: () => moving,
    showOverdrawInspector: false,
    terrain: null,
  };
  return { map, calls };
}

// Runs the queued "later" callbacks as the browser would, one at a time.
function steps() {
  const queue = [];
  const later = (fn) => queue.push(fn);
  const run = (limit = 1000) => { let n = 0; while (queue.length && n++ < limit) queue.shift()(); return n; };
  return { later, run, left: () => queue.length };
}

test('the deepest handoff links its missing programs ahead of the pinch, once', () => {
  const deepest = DRAWINGS.at(-1);
  const layers = [
    layer(`dot-${deepest.id}`, 'circle'),
    layer(`name-${deepest.id}`, 'symbol', { layout: { 'text-field': {} } }),
  ];
  const { map, calls } = fakeMap(layers);
  const { later, run } = steps();
  const warm = prewarmPrograms(map, { later });
  warm.schedule(deepest);
  run();
  assert.deepEqual(calls.map((c) => c.name).sort(), ['circle', 'symbolSDF']);
  assert.equal(calls[0].at, Math.floor(deepest.zoom), 'the configuration is made at the drawing\'s tile zoom');

  const before = calls.length;
  warm.schedule(deepest);
  run();
  assert.equal(calls.length, before, 'the same pair is not linked twice');

  layers.push(layer(`dash-${deepest.id}`, 'line', { paint: { 'line-dasharray': { constantOr: () => [2] } } }));
  warm.schedule(deepest, true);
  run();
  assert.deepEqual(calls.slice(before).map((c) => c.name), ['lineSDF'], 'a layer that arrives later is added');
});

test('earlier drawings and a moving map are left to the pinch', () => {
  const layers = [layer(`dot-${DRAWINGS[0].id}`, 'circle')];
  const early = fakeMap(layers);
  const first = steps();
  prewarmPrograms(early.map, { later: first.later }).schedule(DRAWINGS[0]);
  first.run();
  assert.equal(early.calls.length, 0, 'only the deepest handoff is prepared');

  const moving = fakeMap([layer(`dot-${DRAWINGS.at(-1).id}`, 'circle')], { moving: true });
  const second = steps();
  prewarmPrograms(moving.map, { later: second.later }).schedule(DRAWINGS.at(-1));
  second.run();
  assert.equal(moving.calls.length, 0, 'a pinch in progress is not blocked');
});
