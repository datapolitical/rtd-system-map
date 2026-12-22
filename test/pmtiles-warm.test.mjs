// #297 repeat-visit regression: the opening view's tiles must start loading in
// the head script (as loose tiles do, #218-#220), not after main.js creates the
// loader. The head script cannot import the PMTiles library (no module graph
// there), so it warms the exact byte ranges the loader will ask for: header,
// root directory and the opening tiles. These tests run the head script and
// the loader against a scripted range network and count range reads.
// Without the warm-up the first visit waited archives.json -> header ->
// directory -> tiles serially (about 3.7 s at 4G vs 1.6 s loose, measured
// 2026-12-13); with it the ranges overlap the script loads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { buildPMTiles } from '../scripts/lib/pmtiles-writer.mjs';
import { createLoaderFromManifest, openingRangeRequests, warmedFetchSource } from '../public/js/sheets/pmtiles.js';
import { openingTilePaths } from '../scripts/lib/opening-tiles.mjs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const main = readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');

// The head warm-up script (index.html): find the inline script that fills window.early tiles.
function headScript() {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const s = scripts.find((t) => t.includes('data-early') && t.includes('__pmtilesRange')) || scripts.find((t) => t.includes('data-early'));
  assert.ok(s, 'head opening-tile warm-up script exists');
  return s;
}
function runHead({ search = '', hash = '', fetchImpl, early = '{"ground":10,"sheet-1":9}', ranges = null, view = '10/39.747/-104.98', width = 390, height = 664, controlled = false }) {
  const calls = [];
  const context = {
    navigator: controlled ? { serviceWorker: { controller: {} } } : {},
    URLSearchParams, location: { search, hash }, window: {}, innerWidth: width, innerHeight: height,
    document: { getElementById: () => ({ dataset: { view, early, archives: JSON.stringify([{ family: 'ground', file: 'g.pmtiles', minZoom: 10, maxZoom: 10 }]), ...(ranges ? { ranges: JSON.stringify(ranges) } : {}) } }) },
    fetch: (url, opts) => { calls.push({ url: String(url), opts }); return fetchImpl(url, opts); },
    Response, Uint8Array, ArrayBuffer, JSON, Math, Number, encodeURIComponent, DecompressionStream,
  };
  context.window = context; // window.early etc. land on the sandbox global like a page
  vm.runInNewContext(headScript(), context);
  return { calls, window: context };
}

test('head script warms PMTiles ranges for the opening view by default', async () => {
  const { calls, window } = runHead({
    fetchImpl: async (url, opts) => {
      const u = String(url);
      if (u.endsWith('archives.json')) return new Response(JSON.stringify({ version: 1, archives: [] }), { status: 200 });
      return new Response(new Uint8Array(16), { status: 206, headers: { 'content-range': 'bytes 0-15/1000' } });
    },
  });
  // Allow the async warm-up chain to run.
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(!calls.some((c) => c.url.endsWith('/tiles/archives.json')), 'no archives.json fetch when the build-time stamp is present (that round-trip is the first-visit gap, #297): ' + calls.map((c) => c.url).join(', '));
  assert.ok(calls.some((c) => c.url.endsWith('/tiles/g.pmtiles')), 'header range starts at once from the stamped archive list');
  assert.ok(window.__pmtilesRange, 'warm range helper exposed for the loader');
});

// The tile paths the head script computes for the opening view, from data-early.
function openingPaths(early, z = 10, lat = 39.747, lon = -104.98, w = 390, h = 664) {
  const out = [];
  for (const [name, tz] of Object.entries(early)) {
    const n = 2 ** tz, size = (512 * 2 ** z) / n;
    const cx = ((lon + 180) / 360) * n;
    const cy = ((1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2) * n;
    for (let x = Math.floor(cx - w / 2 / size); x <= Math.floor(cx + w / 2 / size); x++)
      for (let y = Math.floor(cy - h / 2 / size); y <= Math.floor(cy + h / 2 / size); y++) out.push([name, `/tiles/${name}/${tz}/${x}/${y}.pbf`]);
  }
  return out;
}

test('stamped opening ranges warm only the opening drawing\'s sheet, not coarser fallbacks', async () => {
  const early = { ground: 10, 'sheet-0': 8, 'sheet-1': 10 };
  const ranges = {};
  for (const [name, path] of openingPaths(early)) ranges[path] = [`${name}.pmtiles`, 1, 2, 0];
  assert.ok(Object.keys(ranges).some((k) => k.includes('/sheet-0/')), 'fixture has a coarser sheet path');
  const { calls, window } = runHead({
    early: JSON.stringify(early), ranges,
    fetchImpl: async () => new Response(new Uint8Array(16), { status: 206, headers: { 'content-range': 'bytes 0-15/1000' } }),
  });
  await new Promise((r) => setTimeout(r, 10)); // let the gate's .then define it
  assert.equal(typeof window.__startEarlyTiles, 'function', 'main.js can start the stamped ranges');
  window.__startEarlyTiles();
  await new Promise((r) => setTimeout(r, 50));
  const files = calls.map((c) => c.url);
  assert.ok(files.some((u) => u.includes('/tiles/ground.pmtiles')), 'opening ground is warmed');
  assert.ok(files.some((u) => u.includes('/tiles/sheet-1.pmtiles')), 'opening sheet is warmed');
  assert.ok(!files.some((u) => u.includes('/tiles/sheet-0.pmtiles')), 'coarser fallback sheet is not warmed: ' + files.join(', '));
});

test('head warm-up covers the staged opening drawing zoom, not only the fractional live view (#968)', async () => {
  // The opening view sits a quarter step into sheet-1's band (data-view z10.25),
  // while drawing-handoff stages sheet-1 and ground tile managers at floor(drawing.zoom)
  // = 10. At the staged zoom a 390x844 phone covers both x=212 and x=213 (y=387..389);
  // computing the warm set at 10.25 misses x=212, so those tiles wait behind the archive
  // header -> directory chain after map-made. All staged paths must start at map-made.
  const lat = 39.74593199, lon = -105.001777;
  const early = { ground: 10, 'sheet-1': 10 };
  const paths = openingPaths(early, 10, lat, lon, 390, 844);
  assert.ok(paths.some(([, p]) => p.includes('/10/212/388.pbf')), 'fixture has the staged-only column');
  const ranges = {};
  const wanted = [];
  for (const [i, [name, path]] of paths.entries()) {
    const start = 100 + i * 2;
    ranges[path] = [`${name}.pmtiles`, start, start + 1, 0];
    wanted.push({ url: `/tiles/${name}.pmtiles`, start, end: start + 1 });
  }
  const { calls, window } = runHead({
    view: `10.25/${lat}/${lon}`, width: 390, height: 844,
    early: JSON.stringify(early), ranges,
    fetchImpl: async () => new Response(new Uint8Array(16), { status: 206 }),
  });
  await new Promise((r) => setTimeout(r, 10));
  window.__startEarlyTiles?.();
  await new Promise((r) => setTimeout(r, 50));
  // A first visit reads contiguous runs, so a tile's range is covered by a run rather
  // than requested as its own key: every staged tile range must lie inside one read
  // of its archive, including the staged-only column.
  const reads = calls.map((c) => {
    const m = /bytes=(\d+)-(\d+)/.exec(c.opts?.headers?.range ?? '');
    return m ? { url: c.url, start: Number(m[1]), end: Number(m[2]) } : null;
  }).filter(Boolean);
  for (const w of wanted) assert.ok(reads.some((r) => r.url === w.url && r.start <= w.start && r.end >= w.end), `staged tile range ${w.url} ${w.start}-${w.end} is read: ${JSON.stringify(reads)}`);
  assert.ok(!calls.some((c) => /bytes=0-16383/.test(c.opts?.headers?.range ?? '')), 'no archive header reads when every staged opening tile is stamped: ' + calls.map((c) => c.url + ' ' + c.opts?.headers?.range).join(', '));
});

test('opening range stamp covers the staged drawing zoom the head warms (#968)', () => {
  const view = '10.25/39.74593199/-105.00177700';
  const early = { ground: 10, 'sheet-1': 10 };
  const stamped = openingTilePaths({ view, early, sizes: [{ width: 480, height: 960 }, { width: 1800, height: 1200 }] });
  const phone = openingTilePaths({ view, early, sizes: [{ width: 390, height: 844 }] });
  assert.equal(phone.size, 12, 'phone covers both columns x 3 rows for ground and sheet-1 at the staged zoom');
  for (const path of phone) assert.ok(stamped.has(path), `stamped ranges cover the phone's staged tile ${path}`);
  assert.ok(stamped.has('/tiles/ground/10/212/387.pbf') && stamped.has('/tiles/sheet-1/10/213/389.pbf'), 'both columns stamped');
  assert.ok(phone.has('/tiles/sheet-1/10/212/388.pbf'), 'the staged-only column is in the phone warm set');
});

test('a first visit reads each contiguous run of opening bytes once, not once per tile (#1113)', async () => {
  const view = '10/39.747/-104.98', width = 480, height = 960, early = { ground: 10 };
  const tiles = openingPaths(early, 10, 39.747, -104.98, width, height).map(([, path]) => path);
  assert.ok(tiles.length >= 4, 'fixture has several opening tiles: ' + tiles.length);
  // Two adjacent tiles, then the rest separated: one run of two plus one run each.
  const body = new Uint8Array(2000).map((_, i) => i % 251);
  const ranges = {};
  tiles.forEach((path, i) => {
    const start = i === 0 ? 100 : i === 1 ? 150 : 300 + (i - 2) * 100;
    ranges[path] = ['g.pmtiles', start, start + 49, 0];
  });
  const reads = [];
  const { window } = runHead({
    view, width, height, early: JSON.stringify(early), ranges,
    fetchImpl: async (url, opts) => {
      const m = /bytes=(\d+)-(\d+)/.exec(opts.headers.range);
      reads.push(opts.headers.range);
      return new Response(body.slice(Number(m[1]), Number(m[2]) + 1), { status: 206 });
    },
  });
  await new Promise((r) => setTimeout(r, 10));
  window.__startEarlyTiles();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(reads.length, tiles.length - 1, `one read per run, not per tile: ${reads.join(', ')}`);
  assert.deepEqual(reads.slice(0, 2), ['bytes=100-199', 'bytes=300-349'], 'adjacent ranges merge; a gap is not read: ' + reads.join(', '));
  for (const [i, path] of tiles.entries()) {
    const start = ranges[path][1];
    assert.deepEqual([...new Uint8Array(await window.__pmtilesEarly[path])], [...body.slice(start, start + 50)], `tile ${i} gets its own bytes from the run`);
  }
});

test('a repeat visit keeps the exact per-tile ranges its worker range cache holds (#1113)', async () => {
  const view = '10/39.747/-104.98', width = 480, height = 960, early = { ground: 10 };
  const tiles = openingPaths(early, 10, 39.747, -104.98, width, height).map(([, path]) => path);
  const ranges = {};
  tiles.forEach((path, i) => { ranges[path] = ['g.pmtiles', 100 + i * 100, 100 + i * 100 + 49, 0]; });
  const reads = [];
  const { window } = runHead({
    view, width, height, early: JSON.stringify(early), ranges, controlled: true,
    fetchImpl: async (url, opts) => { reads.push(opts.headers.range); return new Response(new Uint8Array(50), { status: 206 }); },
  });
  await new Promise((r) => setTimeout(r, 10));
  window.__startEarlyTiles();
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(reads.sort(), tiles.map((path) => `bytes=${ranges[path][1]}-${ranges[path][2]}`).sort(), 'the same exact ranges the worker cached, so a repeat visit stays at zero bytes');
});

test('head script does not warm PMTiles ranges in loose mode', async () => {
  const { calls } = runHead({
    search: '?tiles=loose',
    fetchImpl: async () => new Response(new Uint8Array(4), { status: 200 }),
  });
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(!calls.some((c) => c.url.endsWith('archives.json')), 'no archives.json fetch in loose mode');
  assert.ok(calls.some((c) => c.url.includes('/tiles/ground/')), 'loose tiles still fetched in loose mode');
});

test('openingRangeRequests lists one header range per opening archive', () => {
  const reqs = openingRangeRequests([{ family: 'ground', file: 'g.pmtiles', minZoom: 8, maxZoom: 11 }], [
    { family: 'ground', z: 10, x: 212, y: 387 },
    { family: 'ground', z: 10, x: 213, y: 388 },
  ], 'https://example.test/tiles/');
  assert.equal(reqs.length, 1, 'one header range per archive (tiles follow from the directory): ' + JSON.stringify(reqs));
  assert.ok(reqs[0].url.endsWith('g.pmtiles') && reqs[0].range === 'bytes=0-16383', 'the 16 KiB header range');
});

test('loader shares one header+directory read across opening tiles', async () => {
  const tiles = [];
  for (const [z, x, y] of [[10, 212, 387], [10, 212, 388], [10, 213, 387], [10, 213, 388]]) {
    tiles.push({ z, x, y, data: Buffer.from(`tile-${z}/${x}/${y}`) });
  }
  const archive = buildPMTiles(tiles);
  const reads = [];
  // A FetchSource-shaped source over the in-memory archive (same shape the pack test uses).
  const source = {
    getKey: () => 'https://example.test/tiles/g.pmtiles',
    getBytes: async (offset, length) => {
      reads.push([offset, offset + length - 1]);
      return { data: archive.buffer.slice(archive.byteOffset + offset, archive.byteOffset + offset + length) };
    },
  };
  const { PMTiles } = await import('pmtiles');
  const reader = new PMTiles(source);
  const loader = createLoaderFromManifest(
    { version: 1, archives: [{ family: 'ground', file: 'g.pmtiles', minZoom: 10, maxZoom: 10 }] },
    'https://example.test/tiles/',
    () => reader,
  );
  const got = await Promise.all(tiles.map((t) => loader.tile(`/tiles/ground/${t.z}/${t.x}/${t.y}.pbf`)));
  assert.deepEqual(got.map((b) => Buffer.from(b).toString()), tiles.map((t) => `tile-${t.z}/${t.x}/${t.y}`));
  // One header read (0-16383) and one directory read serve all four tiles; a fresh
  // reader per tile would read header+directory four times (8+ reads).
  const headerReads = reads.filter(([a, b]) => a === 0 && b === 16383).length;
  assert.equal(headerReads, 1, `header read once, reads: ${JSON.stringify(reads)}`);
  assert.ok(reads.length <= 2 + tiles.length, `reads bounded (header+dir+tiles): ${JSON.stringify(reads)}`);
});

test('head warm-up slices a whole-file (200) range answer (#694)', async () => {
  // A cold Cloudflare Pages edge answers a range request with 200 and the whole archive.
  // The warm-up must take its slice out of that body: handing the whole file on as the
  // slice made the directory parse garbage and the tile decode fail, so the map stayed
  // on Loading… (seen on iPhone Safari after the 09:55 deploy, #694).
  const archive = buildPMTiles([{ z: 10, x: 213, y: 388, data: Buffer.from('tile-bytes') }]);
  const full = archive.buffer.slice(archive.byteOffset, archive.byteOffset + archive.byteLength);
  const { window } = runHead({ fetchImpl: async () => new Response(full.slice(0)) });
  const path = '/tiles/ground/10/213/388.pbf';
  for (let i = 0; i < 200 && !window.__pmtilesEarly?.[path]; i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(window.__pmtilesEarly?.[path], 'opening tile warmed from whole-file answers: ' + Object.keys(window.__pmtilesEarly ?? {}).join(','));
  const data = await window.__pmtilesEarly[path];
  assert.equal(Buffer.from(data).toString(), 'tile-bytes');
});

test('loader slices a whole-file (200) range answer instead of failing (#694)', async () => {
  const tiles = [{ z: 10, x: 212, y: 387, data: Buffer.from('tile-10/212/387') }];
  const archive = buildPMTiles(tiles);
  const full = archive.buffer.slice(archive.byteOffset, archive.byteOffset + archive.byteLength);
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(full.slice(0)); // Range ignored: whole file
  try {
    const loader = createLoaderFromManifest(
      { version: 1, archives: [{ family: 'ground', file: 'g.pmtiles', minZoom: 10, maxZoom: 10 }] },
      'https://example.test/tiles/',
    );
    const got = await loader.tile('/tiles/ground/10/212/387.pbf');
    assert.equal(Buffer.from(got).toString(), 'tile-10/212/387');
  } finally { globalThis.fetch = realFetch; }
});

test('head warm-up treats a slice past EOF of a whole-file answer as no range (#694 review)', async () => {
  // A 206 server answers a range starting past EOF with 416, which rangeFetch maps to
  // null and every caller guards on. A 200 whole-file answer sliced past EOF must give
  // the same null, not an empty buffer handed on as the directory/tile bytes.
  const { window } = runHead({ fetchImpl: async () => new Response(new Uint8Array(100)) });
  assert.equal(await window.__pmtilesRange('/tiles/g.pmtiles', 'bytes=200-300'), null);
});

test('head warm-up stops on a truncated directory instead of spinning (#694 review)', async () => {
  const fake = new Uint8Array(130);
  const dv = new DataView(fake.buffer);
  dv.setUint32(8, 127, true); // rootDirectoryOffset, per the header layout the head script reads
  dv.setUint32(16, 3, true); // rootDirectoryLength
  fake[127] = 0x80; fake[128] = 0x80; fake[129] = 0x80; // varints that never terminate inside the directory
  const { window } = runHead({ fetchImpl: async () => new Response(fake.slice(0)) });
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(window.__pmtilesEarly?.['/tiles/ground/10/213/388.pbf'], undefined, 'no tile warmed from a truncated directory');
});

test('loader treats a whole-file answer that starts past EOF as 416 (#694 review)', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(new Uint8Array(16)); // Range ignored: whole file
  try {
    const source = warmedFetchSource('https://example.test/tiles/g.pmtiles', new Map());
    await assert.rejects(() => source.getBytes(20, 4), /416/);
    const short = await source.getBytes(14, 10);
    assert.equal(short.data.byteLength, 2, 'a range running past EOF is truncated, as a 206 clamp would leave it');
  } finally { globalThis.fetch = realFetch; }
});

test('a whole-file answer is kept and later ranges are sliced from it (#1067)', async () => {
  // Cloudflare Pages (and a dev server) answers a range request with the whole
  // archive. Re-downloading it for the header, each directory and each tile
  // saturates a phone network; the first answer must serve every later range.
  const realFetch = globalThis.fetch;
  const body = new Uint8Array(Array.from({ length: 100 }, (_, i) => i));
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response(body); };
  try {
    const source = warmedFetchSource('https://example.test/tiles/g.pmtiles', new Map());
    const header = await source.getBytes(0, 16);
    const tile = await source.getBytes(40, 8);
    assert.equal(calls, 1, 'one whole-file download serves every later range');
    assert.deepEqual([...new Uint8Array(header.data)], [...body.slice(0, 16)]);
    assert.deepEqual([...new Uint8Array(tile.data)], [...body.slice(40, 48)]);
  } finally { globalThis.fetch = realFetch; }
});

test('map protocol hands opening tiles to the map without a second archive read (towncrier: early reuse)', async () => {
  // The protocol handler must prefer a warmed opening promise (window.early[path])
  // over starting a new archive read, exactly as loose tiles do — otherwise the
  // warm-up ranges are fetched twice and the first draw still waits serially.
  const source = main.match(/maplibregl\.addProtocol\('early',[\s\S]*?\n\}\);/)[0];
  assert.match(source, /window\.early/, 'protocol consults window.early');
  assert.ok(source.indexOf('window.early') < source.indexOf('pmtilesLoader.tile') || /early\?\.\[path\]/.test(source),
    'opening promise is checked before (or instead of) a fresh archive read for opening tiles');
});
