// The opening-view recording, taken in the build that deploys it: the site just built in
// public/ is served on this machine and scripts/poster.mjs records its view, drawing,
// early tiles and programs from it, so they always go live with the drawing they front.
// (No loading pictures are written any more; the page shows an inline sketch, #250.)
//
//   node scripts/poster-build.mjs
//
// A browser that won't install or start is a FAILED build (exit 1): swallowing
// it used to leave empty {} stamps in #poster on CI while the build reported
// success, so the live page fell back to "Loading…" on plain ground. Principle 1
// ("Nothing a rider acts on is wrong", docs/principles.md): a silent empty stamp
// is wrong data shipped as if it were evidence.
import { createServer } from 'node:http';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareStamp } from './lib/page-stamp.mjs';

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
    let bytes = await readFile(file);
    // The tracked index.html carries #poster's stamp from the last deploy, not this
    // build; serving it unchanged made the recording read archives that are not on
    // disk (PMTiles wrong magic, no transit). Strip a mismatched stamp; poster.mjs
    // writes the fresh one afterwards.
    if (extname(file) === '.html') {
      try {
        const { archives } = JSON.parse(await readFile(join(ROOT, 'tiles/archives.json'), 'utf8'));
        bytes = Buffer.from(prepareStamp(bytes.toString('utf8'), archives, { label: 'poster-build' }).html);
      } catch (err) { if (err instanceof SyntaxError || err.code === 'ENOENT') { /* loose build: no stamp to check */ } else throw err; }
    }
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
// The committed index.html carries the #poster stamp of the build that last wrote it, while
// this run serves the tiles of the build just made. A stale stamp makes the page request
// archives that are not there (wrong PMTiles magic): no transit draws and only part of the
// programs link (job 1789; qa/badge-contrast/run.sh does the same for its capture). Strip it
// for the recording; poster.mjs writes this build's stamp at the end.
const PAGE = new URL('../public/index.html', import.meta.url);
await writeFile(PAGE, (await readFile(PAGE, 'utf8')).replace(/<div id="poster"[^>]*>/, '<div id="poster">'));
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const site = `http://127.0.0.1:${server.address().port}/`;

let done = false;
let failed = false;
try {
  // Install is best-effort (CI images may already carry Chromium); the recording
  // itself is not: if poster.mjs fails, this build fails.
  if (!process.env.POSTER_SKIP_BROWSER_INSTALL && !(await run('npx', ['playwright', 'install', 'chromium', '--only-shell']))) console.log('poster: browser install failed; trying the recording anyway (a preinstalled browser may still work)');
  done = await run(process.execPath, [fileURLToPath(new URL('poster.mjs', import.meta.url)), site]);
  if (!done) failed = true;
  const step = async (label, args) => { if (done && !(await run(process.execPath, args))) { console.log(`poster: ${label}`); failed = true; } };
  // The loading sketch, from the opening view just recorded and the rail lines (scripts/sketch.mjs).
  await step('the loading sketch was not written; run node scripts/sketch.mjs', [fileURLToPath(new URL('sketch.mjs', import.meta.url))]);
  // The sharing image, from the same build (scripts/og-image.mjs).
  await step('the sharing image was not taken; public/og.png is as it was', [fileURLToPath(new URL('og-image.mjs', import.meta.url)), site]);
  // The icons, cropped from the same build (scripts/icons.mjs).
  await step('the icons were not taken; public/icons is as it was', [fileURLToPath(new URL('icons.mjs', import.meta.url)), site]);
  // The printable card and the slide, from the same build (scripts/card.mjs, #188).
  await step('the card and slide were not made; public/share is as it was', [fileURLToPath(new URL('card.mjs', import.meta.url)), site]);
} finally {
  server.close();
}
console.log(done && !failed ? 'poster: opening view recorded from this build' : 'poster: FAILED - opening view not recorded from this build');
process.exit(done && !failed ? 0 : 1);
