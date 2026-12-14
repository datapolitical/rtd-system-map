// The opening-view recording, taken in the build that deploys it: the site just built in
// public/ is served on this machine and scripts/poster.mjs records its view, drawing,
// early tiles and programs from it, so they always go live with the drawing they front.
// (No loading pictures are written any more; the page shows an inline sketch, #250.)
//
//   node scripts/poster-build.mjs
//
// A browser that won't install or start leaves the build as it is: the page then falls back
// to its defaults and shows "Loading…" on plain ground.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../public/', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.geojson': 'application/geo+json', '.css': 'text/css', '.pbf': 'application/x-protobuf',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
};

// Not spawnSync: the server below answers the browser from this same process.
const run = (cmd, args) => new Promise((ok) => spawn(cmd, args, { stdio: 'inherit', env: process.env }).on('close', (code) => ok(code === 0)).on('error', () => ok(false)));

const server = createServer(async (req, res) => {
  try {
    let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (path.includes('..')) throw new Error('outside');
    if (path.endsWith('/')) path += 'index.html';
    const file = join(ROOT, path);
    if (!(await stat(file)).isFile()) throw new Error('not a file');
    const bytes = await readFile(file);
    // Range, as a browser's PMTiles reader asks: without a 206 and a
    // Content-Length the reader refuses the archive and the recording
    // comes back with no tiles (the page then asks for none at once).
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
    if (range) {
      const from = Number(range[1]);
      const to = Math.min(bytes.length - 1, range[2] ? Number(range[2]) : bytes.length - 1);
      if (from > to) {
        res.writeHead(416, { 'content-range': `bytes */${bytes.length}` }).end();
        return;
      }
      res.writeHead(206, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        'content-length': to - from + 1,
        'content-range': `bytes ${from}-${to}/${bytes.length}`,
        'accept-ranges': 'bytes',
      });
      res.end(bytes.subarray(from, to + 1));
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': bytes.length });
    res.end(bytes);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const site = `http://127.0.0.1:${server.address().port}/`;

let done = false;
try {
  if (!(await run('npx', ['playwright', 'install', 'chromium', '--only-shell']))) console.log('poster: the browser did not install');
  else done = await run(process.execPath, [fileURLToPath(new URL('poster.mjs', import.meta.url)), site]);
  // The loading sketch, from the opening view just recorded and the rail lines (scripts/sketch.mjs).
  if (done && !(await run(process.execPath, [fileURLToPath(new URL('sketch.mjs', import.meta.url))]))) console.log('poster: the loading sketch was not written; run node scripts/sketch.mjs');
  // The sharing image, from the same build (scripts/og-image.mjs).
  if (done && !(await run(process.execPath, [fileURLToPath(new URL('og-image.mjs', import.meta.url)), site]))) console.log('poster: the sharing image was not taken; public/og.png is as it was');
  // The icons, cropped from the same build (scripts/icons.mjs).
  if (done && !(await run(process.execPath, [fileURLToPath(new URL('icons.mjs', import.meta.url)), site]))) console.log('poster: the icons were not taken; public/icons is as it was');
  // The printable card and the slide, from the same build (scripts/card.mjs, #188).
  if (done && !(await run(process.execPath, [fileURLToPath(new URL('card.mjs', import.meta.url)), site]))) console.log('poster: the card and slide were not made; public/share is as it was');
} finally {
  server.close();
}
console.log(done ? 'poster: opening view recorded from this build' : 'poster: opening view not recorded from this build; the page shows "Loading…" on plain ground until a build records it');
