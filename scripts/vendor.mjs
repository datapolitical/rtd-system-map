// Copy the browser libraries the site uses out of node_modules into
// public/vendor, so the site serves them itself instead of from a CDN
// (DESIGN.md, "Quality floor"), and draw the map's glyphs from the same font.
// Their versions are pinned in package.json.

import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { brotliCompressSync, constants as zlib } from 'node:zlib';
import { buildGlyphs } from './glyphs.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'public/vendor');

const FILES = {
  // MapLibre is ES modules; the main file loads the worker from beside itself.
  'maplibre-gl.mjs': 'maplibre-gl/dist/maplibre-gl.mjs',
  'maplibre-gl-shared.mjs': 'maplibre-gl/dist/maplibre-gl-shared.mjs',
  'maplibre-gl-worker.mjs': 'maplibre-gl/dist/maplibre-gl-worker.mjs',
  'maplibre-gl.css': 'maplibre-gl/dist/maplibre-gl.css',
  'fflate.mjs': 'fflate/esm/browser.js',
  'overpass-latin.woff2': '@fontsource-variable/overpass/files/overpass-latin-wght-normal.woff2',
  'overpass-latin-ext.woff2': '@fontsource-variable/overpass/files/overpass-latin-ext-wght-normal.woff2',
};

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
for (const [name, from] of Object.entries(FILES)) {
  await copyFile(path.join(ROOT, 'node_modules', from), path.join(OUT, name));
}
// pmtiles's ESM bundle imports fflate for its gzip fallback. Browsers with
// DecompressionStream never take that path, so load the fallback only then:
// fflate is 22 KB on the first visit's critical path otherwise.
let pmtilesEsm = await readFile(path.join(ROOT, 'node_modules/pmtiles/dist/esm/index.js'), 'utf8');
pmtilesEsm = pmtilesEsm.replace('import{decompressSync as W}from"fflate";', '')
  .replace('return W(new Uint8Array(o));', 'return import("./fflate.mjs").then((m) => m.decompressSync(new Uint8Array(o)));');
if (pmtilesEsm.includes('from"fflate"') || !pmtilesEsm.includes('import("./fflate.mjs")')) throw new Error('vendor: pmtiles gzip fallback changed; update the lazy-fflate rewrite');
await writeFile(path.join(OUT, 'pmtiles.mjs'), pmtilesEsm);
// MapLibre 6.19 can throw from symbol placement when a layer's bucket was empty
// when it was uploaded and gained symbols later in the same frame (the drawing
// handoff makes a layer visible mid-zoom): the dynamic layout buffer does not
// exist yet. Such a bucket has no GPU buffers at all, so guarding the update
// loses nothing that could have drawn, and the next tile upload creates them.
// Seen as an uncaught "Cannot read properties of undefined (reading
// 'updateData')" in the rapid-tap check (qa/checks/steps.spec.mjs). Remove when
// a MapLibre release fixes it upstream.
let guarded = 0;
for (const name of ['maplibre-gl.mjs', 'maplibre-gl-worker.mjs']) {
  const file = path.join(OUT, name);
  const code = await readFile(file, 'utf8');
  const count = code.match(/\.dynamicLayoutVertexBuffer\.updateData\(/g)?.length ?? 0;
  if (count === 0) continue;
  guarded += count;
  await writeFile(file, code.replaceAll('.dynamicLayoutVertexBuffer.updateData(', '.dynamicLayoutVertexBuffer?.updateData('));
}
if (guarded === 0) throw new Error('vendor: maplibre dynamic layout upload changed; update the guard');
const glyphs = await buildGlyphs(path.join(OUT, 'glyphs'), { dataDir: path.join(ROOT, 'public/data') });

// The one file main.js cannot run without, precompressed as hard as brotli goes
// (#587). Pages compresses it itself, but at its own setting: 306 KB on the wire
// for this 1.08 MB file, where quality 11 is 245 KB. On Fast 4G that 61 KB is
// ~340 ms of the wait before rtd:main, and the wait is the transfer's, not the
// ordering's (rtd:main lands ~50 ms after this file finishes). functions/_middleware.js
// serves this body with its own Content-Encoding when the browser accepts brotli,
// and lets Pages answer as before otherwise. Kept out of the page's own fetch path:
// index.html's modulepreload still asks for /vendor/maplibre-gl.mjs by name.
const maplibre = await readFile(path.join(OUT, 'maplibre-gl.mjs'));
const brotli = brotliCompressSync(maplibre, { params: { [zlib.BROTLI_PARAM_QUALITY]: zlib.BROTLI_MAX_QUALITY } });
await writeFile(path.join(OUT, 'maplibre-gl.mjs.br'), brotli);
console.log(`maplibre-gl.mjs.br: ${maplibre.length} -> ${brotli.length} bytes (brotli q${zlib.BROTLI_MAX_QUALITY})`);
console.log(`Copied ${Object.keys(FILES).length + 1} files and drew ${glyphs} glyph files in public/vendor`);
