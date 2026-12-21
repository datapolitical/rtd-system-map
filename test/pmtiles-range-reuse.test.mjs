// #1090: a tile MapLibre drops during a zoom and asks for again (the drawing
// handoff recreates it) must reuse the PMTiles range already read. On a slow
// phone link the second read is ~65-85 KB of the sweep's bytes spent twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPMTiles } from '../scripts/lib/pmtiles-writer.mjs';
import { createLoaderFromManifest, RangeCache } from '../public/js/sheets/pmtiles.js';

const MANIFEST = { version: 1, archives: [{ family: 'ground', file: 'g.pmtiles', minZoom: 10, maxZoom: 10 }] };
const PATH = '/tiles/ground/10/212/387.pbf';
const TILES = [{ z: 10, x: 212, y: 387, data: Buffer.from('tile-bytes') }];

// One in-memory archive behind a byte-serving host (206 per range, as a warm
// Cloudflare edge answers), recording every range read.
function serve(tiles) {
  const archive = buildPMTiles(tiles);
  const reads = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    const range = opts.headers?.range ?? '';
    reads.push(range);
    const [, start, end] = /bytes=(\d+)-(\d+)/.exec(range).map(Number);
    const last = Math.min(end, archive.byteLength - 1);
    return new Response(archive.slice(start, last + 1), {
      status: 206,
      headers: { 'content-range': `bytes ${start}-${last}/${archive.byteLength}` },
    });
  };
  return { reads, restore: () => { globalThis.fetch = realFetch; } };
}

test('a dropped and recreated tile reuses its completed range (#1090)', async () => {
  const host = serve(TILES);
  try {
    const loader = createLoaderFromManifest(MANIFEST, 'https://example.test/tiles/');
    const first = await loader.tile(PATH);
    const reads = host.reads.length;
    const second = await loader.tile(PATH);
    assert.deepEqual(new Uint8Array(second), new Uint8Array(first));
    assert.equal(host.reads.length, reads, `no range read again for a tile already read: ${host.reads.join(', ')}`);
  } finally { host.restore(); }
});

test('concurrent reads of one tile share one range read (#1090)', async () => {
  let host = serve(TILES);
  let baseline;
  try {
    const loader = createLoaderFromManifest(MANIFEST, 'https://example.test/tiles/');
    await loader.tile(PATH);
    baseline = host.reads.length;
  } finally { host.restore(); }
  host = serve(TILES);
  try {
    const loader = createLoaderFromManifest(MANIFEST, 'https://example.test/tiles/');
    const [a, b] = await Promise.all([loader.tile(PATH), loader.tile(PATH)]);
    assert.deepEqual(new Uint8Array(a), new Uint8Array(b));
    assert.equal(host.reads.length, baseline, `the pair reads no more ranges than one tile: ${host.reads.join(', ')}`);
  } finally { host.restore(); }
});

test('the shared range cache never hands one archive another archive\'s bytes (#1090)', async () => {
  // Two archives read through one loader: their headers share a byte range
  // (0-16383), so a cache keyed by range alone would serve the first archive's
  // header, directory and tile for the second.
  const archives = {
    'g.pmtiles': buildPMTiles([{ z: 10, x: 212, y: 387, data: Buffer.from('ground-tile') }]),
    's.pmtiles': buildPMTiles([{ z: 10, x: 212, y: 387, data: Buffer.from('sheet-tile!') }]),
  };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    const range = opts.headers?.range ?? '';
    const [, start, end] = /bytes=(\d+)-(\d+)/.exec(range).map(Number);
    const file = String(url).split('/').pop();
    const archive = archives[file];
    const last = Math.min(end, archive.byteLength - 1);
    return new Response(archive.slice(start, last + 1), {
      status: 206,
      headers: { 'content-range': `bytes ${start}-${last}/${archive.byteLength}` },
    });
  };
  try {
    const loader = createLoaderFromManifest({
      version: 1,
      archives: [
        { family: 'ground', file: 'g.pmtiles', minZoom: 10, maxZoom: 10 },
        { family: 'sheet-1', file: 's.pmtiles', minZoom: 10, maxZoom: 10 },
      ],
    }, 'https://example.test/tiles/');
    assert.equal(Buffer.from(await loader.tile('/tiles/ground/10/212/387.pbf')).toString(), 'ground-tile');
    assert.equal(Buffer.from(await loader.tile('/tiles/sheet-1/10/212/387.pbf')).toString(), 'sheet-tile!');
  } finally { globalThis.fetch = realFetch; }
});

test('the range cache keeps the newest ranges within its byte budget (#1090)', () => {
  const cache = new RangeCache(12);
  cache.keep('a', new Uint8Array(6));
  cache.keep('b', new Uint8Array(6));
  assert.ok(cache.get('a'), 'a is kept while both fit');
  cache.keep('c', new Uint8Array(6));
  assert.equal(cache.get('b'), undefined, 'the least recently used range goes first');
  assert.ok(cache.get('a') && cache.get('c'), 'the touched and the newest ranges stay');
  cache.keep('huge', new Uint8Array(13));
  assert.equal(cache.get('huge'), undefined, 'a range larger than the budget is not kept');
});
