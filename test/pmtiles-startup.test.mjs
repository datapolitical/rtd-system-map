import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const main = readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');
const preload = html.match(/\(\(\) => \{\s*const params = new URLSearchParams\(location.search\);[\s\S]*?\n  \}\)\(\);/)[0];

test('opening preload warms tiles in both modes (loose whole, packed by range)', async () => {
  for (const [search, expected] of [['', true], ['?tiles=pmtiles', true], ['?tiles=loose', true], ['?pmtiles', true]]) {
    const calls = [];
    const context = { URLSearchParams, location: { search, hash: '' }, window: {}, innerWidth: 390, innerHeight: 664,
      document: { getElementById: () => ({ dataset: { view: '10/39/-105', early: '{"ground":10}' } }) },
      fetch: (url) => { calls.push(String(url)); return Promise.resolve(new Response(JSON.stringify({ version: 1, archives: [] }), { headers: { 'content-type': 'application/json' } })); }, Response, Uint8Array };
    vm.runInNewContext(preload, context);
    // The packed warm-up issues its archives.json fetch asynchronously after this tick.
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(calls.length > 0, expected, search + ': ' + calls.join(', '));
  }
});

test('map protocol does not write whole tiles to a second cache, and still recovers a saved tile offline', async () => {
  // Review of PR #577: writing every loader tile whole into sheets-tiles-v3 duplicated
  // the service worker's range cache on the pan/zoom path. Writes are gone; the read
  // fallback remains for a tile saved by an older visit.
  const source = main.match(/maplibregl\.addProtocol\('early',[\s\S]*?\n\}\);/)[0];
  let protocol, archiveCalls = 0, fileCalls = 0, puts = 0;
  const saved = new Response(new TextEncoder().encode('tile'));
  const cache = { put: async () => { puts++; }, match: async () => saved.clone(), keys: async () => [], delete: async () => true };
  const context = { URL, Response, Uint8Array, ArrayBuffer, isTile: (p) => p.startsWith('/tiles/'), notTile: () => false,
    window: {}, caches: { open: async () => cache }, maplibregl: { addProtocol: (_, fn) => { protocol = fn; } },
    pmtilesLoader: { tile: async () => { archiveCalls++; return new TextEncoder().encode('tile').buffer; } },
    fetch: async () => { fileCalls++; return new Response('file'); }, readEarly: async () => { fileCalls++; return new TextEncoder().encode('file').buffer; } };
  vm.runInNewContext(source, context);
  const request = { url: 'early://https://map.test/tiles/ground/10/1/1.pbf' };
  const abort = { signal: new AbortController().signal };
  assert.equal(new TextDecoder().decode((await protocol(request, abort)).data), 'tile');
  assert.equal(puts, 0, 'no whole-tile cache write on the loader path');
  context.pmtilesLoader = { tile: async () => { throw Error('offline'); } };
  assert.equal(new TextDecoder().decode((await protocol(request, abort)).data), 'tile', 'saved tile recovered when the loader fails');
  context.pmtilesLoader = null;
  assert.equal(new TextDecoder().decode((await protocol(request, abort)).data), 'file');
  assert.equal(fileCalls, 1);
});

test('map startup enables the archive loader by default, loose only on request', () => {
  const selection = main.match(/const search = new URLSearchParams\(location.search\);\s*const usePmtiles = [^;]+;/)[0];
  for (const [search, expected] of [['', true], ['?tiles=pmtiles', true], ['?pmtiles', true], ['?tiles=loose', false]]) {
    assert.equal(vm.runInNewContext(`${selection}\nusePmtiles`, { URLSearchParams, location: { search } }), expected, search);
  }
});

test('cache failures do not discard a successfully downloaded archive tile', async () => {
  const source = main.match(/maplibregl\.addProtocol\('early',[\s\S]*?\n\}\);/)[0];
  for (const failure of ['open', 'put', 'keys', 'delete']) {
    let protocol;
    const cache = {
      put: async () => { if (failure === 'put') throw Error('quota'); },
      keys: async () => { if (failure === 'keys') throw Error('storage'); return Array(3001).fill('old'); },
      delete: async () => { if (failure === 'delete') throw Error('storage'); },
    };
    const context = { URL, Response, isTile: () => true,
      caches: { open: async () => { if (failure === 'open') throw Error('storage'); return cache; } },
      maplibregl: { addProtocol: (_, fn) => { protocol = fn; } },
      pmtilesLoader: { tile: async () => new TextEncoder().encode('downloaded').buffer } };
    vm.runInNewContext(source, context);
    const result = await protocol({ url: 'early://https://map.test/tiles/ground/10/1/1.pbf' }, { signal: new AbortController().signal });
    assert.equal(new TextDecoder().decode(result.data), 'downloaded', failure);
  }
});
