import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { compareRenderedStreet } from '../qa/zoom/rendered-visibility.mjs';

const fixture = JSON.parse(await readFile(new URL('./fixtures/zoom-rendered-streets.json', import.meta.url), 'utf8'));
test('frozen rendered street controls distinguish disappearance, persistence and absent baseline', () => {
  const got = Object.fromEntries(fixture.cases.map(({ name, frames }) => [name, compareRenderedStreet(...frames, name).result]));
  assert.deepEqual(got, { 'Coffman St': 'disappeared-from-viewport', 'Colfax Ave': 'disappeared-from-viewport',
    'Wewatta St': 'disappeared-from-viewport', '15th St': 'visible-in-both', 'Arapahoe Rd': 'visible-in-both',
    'S Allison Pkwy': 'not-observed-before' });
});

test('street match is exact, normalizes whitespace, and ignores unrelated layers', () => {
  const frame = (features, zoom = 15) => ({ features, zoom, at: [-105, 40] });
  const before = frame([{ layer: 'bus-street-3', label: 'Arapahoe\u00a0Rd' }], 14);
  const after = frame([{ layer: 'bus-number-3.5', street: 'Arapahoe Rd', label: '153, 169' }]);
  assert.equal(compareRenderedStreet(before, after, 'Arapahoe Rd').result, 'visible-in-both');
  assert.equal(compareRenderedStreet(before, frame([{ layer: 'bus-number-3.5', properties: { street: 'Arapahoe Rd' } }]), 'Arapahoe Rd').result, 'visible-in-both');
  assert.equal(compareRenderedStreet(before, frame([{ layer: 'name-3', label: 'Arapahoe Rd' }]), 'Arapahoe Rd').result, 'disappeared-from-viewport');
  assert.equal(compareRenderedStreet(before, after, 'Arapahoe').result, 'not-observed-before');
  assert.equal(compareRenderedStreet(before, frame([...after.features, ...after.features]), 'Arapahoe Rd').result, 'ambiguous-instances');
  assert.throws(() => compareRenderedStreet(before, { ...after, at: [-104, 40] }, 'Arapahoe Rd'), /same camera/);
});

test('capture comparisons reject different themes and missing inventories', async () => {
  const { compareCapturedStreets } = await import('../qa/zoom/rendered-visibility.mjs');
  const frames = [{ id: 'light-1', zoom: 14, at: [-105, 40], features: [{ layer: 'bus-street-3', properties: { label: 'Test St' } }] },
    { id: 'light-2', zoom: 15, at: [-105, 40], features: [] }, { id: 'dark-2', zoom: 15, at: [-105, 40], features: [] }];
  assert.equal(compareCapturedStreets({ symbols: frames }, [{ name: 'Test St', before: 'light-1', after: 'light-2' }])[0].result, 'disappeared-from-viewport');
  assert.throws(() => compareCapturedStreets({ symbols: frames }, [{ name: 'Test St', before: 'light-1', after: 'dark-2' }]), /theme/);
  assert.throws(() => compareCapturedStreets({ symbols: frames }, [{ name: 'Test St', before: 'light-1', after: 'light-3' }]), /Missing/);
});
