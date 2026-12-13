// The drawing handoff's warming (#304, item 4). Before it, a no-op warm() passed every test;
// these fail if the neighbouring drawings are not staged ahead of the camera.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DRAWINGS, drawingAt } from '../public/js/sheets/style.js';
import { drawingHandoff } from '../public/js/sheets/drawing-handoff.js';

const [first, second, third, fourth] = DRAWINGS;
const last = DRAWINGS.length - 1;

// A MapLibre stand-in with just what drawingHandoff reaches into.
function fakeMap(zoom, initial, { moving = true } = {}) {
  const sets = ['ground', 'sheet', 'routes'];
  const managers = Object.fromEntries(DRAWINGS.flatMap(({ id }) => sets.map((set) => [`${set}-${id}`, {
    used: false, getIds: () => [], getTileByID: () => null, update() {},
  }])));
  const layers = DRAWINGS.map(({ id }) => ({ id: `rail-${id}`, minzoom: 0, serialize: () => ({}), spec: { id: `rail-${id}`, metadata: { 'rtd:drawing': id } } }));
  const handlers = {};
  const queried = { layers: null };
  const style = { tileManagers: managers, _updateSources() {}, queryRenderedFeatures: (geometry, options) => { queried.layers = options?.layers ?? null; return []; } };
  const map = {
    style, on: (type, fn) => { handlers[type] = fn; },
    getLayer: (id) => layers.find((l) => l.id === id), getLayersOrder: () => layers.map((l) => l.id),
    getStyle: () => ({ layers: layers.map((l) => l.spec) }), isMoving: () => moving,
  };
  const handoff = drawingHandoff(map, initial, { canWarm: () => true, routesVisible: () => false });
  handlers['style.load']();
  return { managers, style, handoff, queried, update: (z) => style._updateSources({ zoom: z }, []) };
}

const sheetUsed = (managers) => DRAWINGS.filter(({ id }) => managers[`sheet-${id}`].used);

test('an untouched local opening requests only its drawing, even after the other layers attach', () => {
  for (const drawing of DRAWINGS.filter((drawing) => !drawing.whole)) {
    const { managers, update } = fakeMap(drawing.zoom, drawing, { moving: false });
    update(drawing.zoom);
    assert.deepEqual(sheetUsed(managers), [drawing]);
  }
});

test('a district opening prepares its local lettering fallback before a cold fast zoom', () => {
  const { managers, update } = fakeMap(first.zoom, first, { moving: false });
  update(first.zoom);
  assert.deepEqual(sheetUsed(managers), [first, second]);
});

test('on a fast zoom the staged drawings ahead and behind are requested before the boundary', () => {
  const zoom = third.zoom - 0.25; // just below the third drawing's boundary
  const { managers, update } = fakeMap(zoom, drawingAt(zoom));
  update(zoom);
  const used = sheetUsed(managers);
  assert.ok(used.includes(drawingAt(zoom)), 'the visible drawing');
  assert.ok(used.includes(third), 'the incoming drawing, ahead of its boundary');
  assert.ok(used.includes(fourth), 'one step further ahead for a fast pinch');
});

test('during a move the coarse drawings stay requested', () => {
  const zoom = DRAWINGS[last].zoom - 0.1;
  const { managers, update } = fakeMap(zoom, drawingAt(zoom));
  update(zoom);
  const used = sheetUsed(managers);
  assert.ok(used.includes(first) && used.includes(second), 'coarse fallback during a move');
});

test('a camera that skips ahead still requests the next step above the visible drawing', () => {
  const zoom = DRAWINGS[last - 1].zoom + 0.5;
  const { managers, update } = fakeMap(zoom, third);
  update(zoom);
  assert.ok(sheetUsed(managers).includes(fourth), 'the step above the drawing still on screen');
});

test('a query naming a layer not in the style (rail-0 race) reaches MapLibre without it', () => {
  const { style, queried } = fakeMap(first.zoom, first, { moving: false });
  style.queryRenderedFeatures(null, { layers: [`rail-${first.id}`, 'rail-0-missing', 'gone'] });
  assert.deepEqual(queried.layers, [`rail-${first.id}`]);
});
