import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

// Exercise the registered production protocol, including its opening preload handoff.
const main = readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');
function protocol(early, fetch) {
  let request;
  const declarations = main.slice(main.indexOf('const isTile ='), main.indexOf('let routeStopData'));
  const registration = main.match(/maplibregl\.addProtocol\('early', [\s\S]*?\n\}\);/)[0];
  vm.runInNewContext(declarations + registration, {
    URL, Uint8Array, ArrayBuffer, Error, fetch, window: { early },
    maplibregl: { addProtocol: (_, handler) => { request = handler; } },
  });
  return (path, signal = new AbortController().signal) => request({ url: `early://https://map.test${path}` }, { signal });
}

test('two ground sources share the opening preload, with transferable buffers of their own', async () => {
  const path = '/tiles/ground/10/213/388.pbf';
  const bytes = new Uint8Array([1, 2, 3]).buffer;
  let fetched = 0;
  const request = protocol({ [path]: Promise.resolve(bytes) }, async () => {
    fetched++;
    return new Response(new Uint8Array([1, 2, 3]));
  });
  const first = await request(path);
  assert.deepEqual([...new Uint8Array(first.data)], [1, 2, 3]);
  structuredClone(first.data, { transfer: [first.data] }); // MapLibre hands bytes to its worker.
  const second = await request(path);
  assert.deepEqual([...new Uint8Array(second.data)], [1, 2, 3]);
  assert.equal(fetched, 0, 'neither consumer downloads an opening tile again');
});

test('a failed preload can still be fetched by the map', async () => {
  const path = '/tiles/sheet-1/9/106/194.pbf';
  let fetched = 0;
  const request = protocol({ [path]: Promise.resolve(null) }, async () => {
    fetched++;
    return new Response(new Uint8Array([4]));
  });
  assert.deepEqual([...new Uint8Array((await request(path)).data)], [4]);
  assert.equal(fetched, 1);
});
