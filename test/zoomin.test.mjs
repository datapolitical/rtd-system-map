import test from 'node:test';
import assert from 'node:assert/strict';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { sheetStyle } from '../public/js/sheets/style.js';
import { landmarkLayers, landmarkSource, directionLayer, DIRECTION_MARK } from '../public/js/sheets/zoomin.js';

const C = { ground: '#000000' };

test('a stop is marked with its direction only where the build gave it a bearing', () => {
  const layers = [];
  directionLayer(C, 'dark', (id, type, rest) => layers.push({ id, type, ...rest }), (k, ...more) => ['all', ['==', ['get', 'kind'], k], ...more]);
  const [layer] = layers;
  assert.deepEqual(layer.filter, ['all', ['==', ['get', 'kind'], 'stop'], ['has', 'bearing']]);
  assert.deepEqual(layer.layout['icon-rotate'], ['get', 'bearing']);
  // east and south sit ahead of the ring by the mark's reach (an offset is in icon sizes)
  const m = DIRECTION_MARK.arrow;
  const offsets = Object.fromEntries(layer.layout['icon-offset'].slice(2, -1).reduce((r, v, i, a) => (i % 2 ? r : [...r, [v, a[i + 1][1]]]), []));
  assert.deepEqual(offsets[0].map(Math.round), [Math.round(m.reach / m.size), 0]);
  assert.deepEqual(offsets[90].map(Math.round), [0, Math.round(m.reach / m.size)]);
});

test('the street-level styles are valid in both themes and read the landmarks the build writes', () => {
  for (const theme of ['light', 'dark']) {
    const style = sheetStyle(theme, [], [], { continuous: true });
    const names = style.layers.find((l) => l.id.startsWith('street-name-'));
    assert.deepEqual(names.layout['text-font'], ['Overpass Bold']);
    assert.ok(style.layers.some((l) => l.id === 'stop-direction-4'));
    style.sources.landmarks = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } };
    style.layers.unshift(...landmarkLayers(C, theme));
    assert.deepEqual(validateStyleMin(style), []);
  }
  assert.match(landmarkSource().data, /\/data\/landmarks\.geojson$/);
});

test('landmarks come in best served first: tier 1 from zoom 15, 2 from 16, 3 from 17', () => {
  assert.deepEqual(landmarkLayers(C, 'light').map((l) => [l.filter[2], l.minzoom]), [[1, 15], [2, 16], [3, 17]]);
});
