// The continuous drawing handoff stages MapLibre's native tile managers and gates
// the live style layers before placement, and the handoff program prewarm (#885) links
// the next drawing's programs through MapLibre's own program cache. Keep this
// compatibility check alongside the browser tests that exercise the actual handoff.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const bundle = readFileSync(new URL('../node_modules/maplibre-gl/dist/maplibre-gl.mjs', import.meta.url), 'utf8');
const used = ['_updateSources', 'tileManagers', 'getIds', 'getTileByID', 'projectedCamera', 'holdingForSymbolFade', 'serialize', '_camera', '_viewAsDrawn', '_projectState',
  'getBucket', 'programConfigurations', 'painter', 'programCache', 'getProgram', 'cacheKey', 'shaderVariantName', 'shaderDefine', 'shaderPreludeCode', 'showOverdrawInspector', 'triggerSymbolPlacement'];

test('MapLibre still has the internals used by drawing-handoff.js and programs.js', () => {
  const missing = used.filter((name) => !bundle.includes(name));
  assert.deepEqual(missing, []);
});
