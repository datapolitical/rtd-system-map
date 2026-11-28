// The continuous drawing handoff stages MapLibre's native tile managers and gates
// the live style layers before placement. Keep this compatibility check alongside
// the browser test that exercises the actual handoff and pre-boundary requests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const bundle = readFileSync(new URL('../node_modules/maplibre-gl/dist/maplibre-gl.mjs', import.meta.url), 'utf8');
const used = ['_updateSources', 'tileManagers', 'getIds', 'getTileByID', 'tilesIn', 'projectedCamera', 'holdingForSymbolFade', 'serialize'];

test('MapLibre still has the internals used by drawing-handoff.js', () => {
  const missing = used.filter((name) => !bundle.includes(name));
  assert.deepEqual(missing, []);
});
