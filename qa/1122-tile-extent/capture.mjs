// #1122 captures: before/after pictures of ground place names whose planned
// centre crossed a tile edge, plus the ground-tile extent warning count from
// the health check's own zoom sequence, in both themes.
// Usage: node qa/1122-tile-extent/capture.mjs <before|after>
//   before: run.sh restores the pre-fix bake and rebuilds the tiles.
//   after:  run.sh rebuilds them with the fix.
// Serves public/ on an ephemeral localhost port with Range support for the
// PMTiles archives, stripping a mismatched #poster stamp in memory only.
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { DRAWINGS, drawingAt } from '../../public/js/sheets/style.js';
import { prepareStamp } from '../../scripts/lib/page-stamp.mjs';
import { stubAnalytics } from '../lib/analytics.mjs';
import { assertTransitRendered, countTransitFeatures } from '../lib/transit-guard.mjs';

const tag = process.argv[2] ?? 'after';
const ROOT = path.resolve(import.meta.dirname, '../..');
const PUBLIC = path.join(ROOT, 'public');
const out = new URL('.', import.meta.url);

// The affected names that are actually lettered (SHERIDAN is excluded from
// place layers because a station shares its name). Positions come from the
// basenames plan, not hardcoded, so they are the emitted planned centres.
const plan = JSON.parse(await readFile(path.join(PUBLIC, 'data', 'basenames.json'), 'utf8'));
const VIEWS = [
  { slug: 'aurora', text: 'AURORA', cls: 'city', zoom: 12 },
  { slug: 'centennial', text: 'CENTENNIAL', cls: 'city', zoom: 12 },
  { slug: 'civic-center', text: 'CIVIC CENTER', cls: 'suburb', zoom: 13 },
  { slug: 'keewaydin', text: 'KEEWAYDIN', cls: 'neighbourhood', zoom: 14 },
].map((v) => {
  const n = plan.names.find((p) => p.text === v.text && p.cls === v.cls);
  if (!n) throw new Error(`capture: ${v.text} (${v.cls}) is not in the basenames plan`);
  return { ...v, at: n.at };
});
const { hub } = JSON.parse(await readFile(path.join(PUBLIC, 'data', 'sheets.json'), 'utf8'));

// A tiny static server for public/ with Range reads for PMTiles. The served
// index.html has a mismatched #poster stamp stripped in memory (the tracked
// file is never edited), so the page reads this build's archives.json.
const html = await readFile(path.join(PUBLIC, 'index.html'), 'utf8');
const archiveDoc = JSON.parse(await readFile(path.join(PUBLIC, 'tiles', 'archives.json'), 'utf8'));
const archives = Array.isArray(archiveDoc) ? archiveDoc : archiveDoc.archives ?? [];
const pageHtml = prepareStamp(html, archives, { label: 'qa/1122-tile-extent' }).html;
const serverSrc = `
import { createServer } from 'node:http';
import { open, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
const ROOT = ${JSON.stringify(PUBLIC)};
const PAGE = ${JSON.stringify(pageHtml)};
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.geojson': 'application/geojson', '.pmtiles': 'application/octet-stream' };
const srv = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    let p = decodeURIComponent(url.pathname);
    if (p === '/') p = '/index.html';
    if (p === '/index.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(PAGE); return; }
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    const size = (await stat(file)).size;
    const type = MIME[path.extname(file)] ?? 'application/octet-stream';
    const range = req.headers.range;
    if (range) {
      const m = /bytes=(\\d+)-(\\d*)/.exec(range);
      const start = Number(m[1]), end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      const fh = await open(file, 'r');
      const buf = Buffer.alloc(end - start + 1);
      try { await fh.read(buf, 0, buf.length, start); } finally { await fh.close(); }
      res.writeHead(206, { 'Content-Type': type, 'Content-Range': \`bytes \${start}-\${end}/\${size}\`, 'Accept-Ranges': 'bytes', 'Content-Length': buf.length });
      res.end(buf);
    } else {
      const buf = await readFile(file);
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes' });
      res.end(buf);
    }
  } catch (e) { console.error('static', req.url, e.message); res.writeHead(404).end('nf'); }
});
srv.listen(0, '127.0.0.1', () => console.log('PORT=' + srv.address().port));
`;
const server = spawn(process.execPath, ['--input-type=module', '-e', serverSrc], { stdio: ['ignore', 'pipe', 'inherit'] });
const port = await new Promise((resolve, reject) => {
  let buf = '';
  const timer = setTimeout(() => { server.kill('SIGKILL'); reject(new Error(`server start timeout: ${buf}`)); }, 30_000);
  server.stdout.on('data', (d) => { buf += d; const m = /PORT=(\d+)/.exec(buf); if (m) { clearTimeout(timer); resolve(Number(m[1])); } });
  server.on('exit', (c) => { clearTimeout(timer); reject(new Error(`server exited ${c}`)); });
});
const base = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = false;
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: theme });
    const page = await context.newPage();
    await stubAnalytics(page);
    const warnings = [];
    page.on('console', (m) => { if (m.type() === 'warning' && /exceeds allowed extent/.test(m.text())) warnings.push(m.text()); });
    page.on('pageerror', (e) => { console.log(`pageerror ${theme}: ${e.message}`); failed = true; });
    const settled = () => page.waitForFunction(() => {
      const map = window.sheetsMap;
      return window.sheetsReady && map && !map.isMoving() && map.isStyleLoaded() && map.areTilesLoaded();
    }, null, { timeout: 90_000 });
    await page.goto(`${base}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
    await settled();
    // The health check's zoom sequence: the ground tiles it loads and the
    // extent warnings they raise.
    const zooms = DRAWINGS.flatMap(({ zoom }, i) => (i ? [zoom - 0.04, zoom, zoom + 0.3] : [zoom, zoom + 0.3]));
    for (const zoom of zooms) {
      const id = drawingAt(zoom).id;
      await page.evaluate(({ zoom, hub }) => { location.hash = `#${zoom.toFixed(2)}/${hub[1]}/${hub[0]}`; }, { zoom, hub });
      await page.waitForFunction((z) => Math.abs(window.sheetsMap.getZoom() - z) < 1e-4, zoom, { timeout: 30_000 });
      await settled();
      await assertTransitRendered(page, { label: `qa/1122 health ${theme} drawing ${id} z${zoom}` });
    }
    console.log(`${tag} ${theme} health zoom sequence: ${warnings.length} extent warning(s)`);
    for (const v of VIEWS) {
      await page.evaluate(({ zoom, lat, lon }) => { location.hash = `#${zoom.toFixed(2)}/${lat}/${lon}`; }, { zoom: v.zoom, lat: v.at[1], lon: v.at[0] });
      await page.waitForFunction((z) => Math.abs(window.sheetsMap.getZoom() - z) < 1e-4, v.zoom, { timeout: 30_000 });
      await settled();
      await page.waitForTimeout(900);
      const transit = await assertTransitRendered(page, { label: `qa/1122 ${tag} ${theme} ${v.slug}` });
      // Poll until the planned name has actually been placed (symbol placement
      // runs after the tiles load, and the first pass at a new zoom can lag).
      const renderedPlaces = () => page.evaluate(() => [...new Set(window.sheetsMap.queryRenderedFeatures()
        .filter((f) => /^place-/.test(String(f.layer?.id ?? '')))
        .map((f) => String(f.properties?.name ?? '').toUpperCase()))]);
      let places = [];
      for (let i = 0; i < 60 && !places.includes(v.text); i++) {
        places = await renderedPlaces();
        if (!places.includes(v.text)) await page.waitForTimeout(500);
      }
      if (!places.includes(v.text)) {
        const layers = await page.evaluate(() => (window.sheetsMap.getStyle().layers ?? []).filter((l) => /^place-/.test(l.id)).map((l) => l.id));
        throw new Error(`qa/1122 ${tag} ${theme} ${v.slug}: ${v.text} not rendered (saw: ${places.join(', ')}; place layers: ${layers.join(', ')})`);
      }
      const file = new URL(`${tag}-${theme}-${v.slug}-z${v.zoom}.png`, out).pathname;
      await page.screenshot({ path: file });
      console.log(`${tag} ${theme} ${v.slug} z${v.zoom}: ${v.text} rendered; transit features ${transit}; extent warnings ${warnings.length}`);
    }
    if (tag === 'before' && warnings.length === 0) throw new Error(`before ${theme}: no extent warning; the capture did not reproduce #1122`);
    if (tag === 'after' && warnings.length > 0) throw new Error(`after ${theme}: ${warnings.length} extent warning(s) remain`);
    await context.close();
  }
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
if (failed) process.exitCode = 1;
