import test from 'node:test';
import assert from 'node:assert/strict';
import { assertTransitRendered, captureWhere, countTransitFeatures } from '../qa/lib/transit-guard.mjs';

// A map stub with just what the guard reads: a style, and rendered features per layer.
function fakeMap({ sheets = 4, ground = 9, controls = 7 } = {}) {
  return {
    zoom: 13,
    getZoom() { return this.zoom; },
    getCenter() { return { lat: 39.75291, lng: -105.00006 }; },
    getStyle() {
      return { layers: [
        { id: 'ground-line', source: 'ground-10', type: 'line' },
        { id: 'sheet-3-line', source: 'sheet-3', type: 'line' },
        { id: 'sheet-3-name', source: 'sheet-3', type: 'symbol' },
        { id: 'routes-3-line', source: 'routes-3', type: 'line' },
        { id: 'keep-off-controls', source: 'controls', type: 'line' },
        { id: 'bg', type: 'background' },
      ] };
    },
    queryRenderedFeatures({ layers }) {
      const id = layers[0];
      const n = id.startsWith('ground') ? ground : id.startsWith('keep') ? controls : sheets;
      return Array.from({ length: n }, () => ({}));
    },
  };
}

const fakePage = (map) => ({ evaluate: async (fn) => fn(map) });

test('counts transit features and ignores ground, controls and the background', () => {
  assert.equal(countTransitFeatures(fakeMap({ sheets: 2, ground: 100, controls: 50 })), 6); // 3 transit layers x 2
});

test('a capture with transit passes the guard', async () => {
  assert.ok(await assertTransitRendered(fakePage(fakeMap()), { label: 'normal' }) > 0);
});

test('a capture with transit blocked fails loudly with the view', async () => {
  const blocked = fakeMap({ sheets: 0 });
  // ground and controls still render; they must not satisfy the guard.
  await assert.rejects(assertTransitRendered(fakePage(blocked), { label: 'blocked' }), (err) => {
    assert.match(err.message, /^blocked: no transit drew \(0 rendered transit features at z13 39\.75291,-105\.00006\)/);
    assert.match(err.message, /stale #poster tile stamp/);
    return true;
  });
});

test('captureWhere says where the page is', () => {
  assert.equal(captureWhere(fakeMap()), 'z13 39.75291,-105.00006');
  assert.equal(captureWhere(null), 'no map');
});
