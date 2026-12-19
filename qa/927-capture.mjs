// Temporary capture for #927: phone viewport, light and dark, at the three pinned places.
// Serves public/ itself, then one page per theme and place. Run after a full build:sheets.
//   node qa/927-capture.mjs before|after
import { chromium } from '@playwright/test';
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { stubAnalytics } from './lib/analytics.mjs';
import { assertTransitRendered } from './lib/transit-guard.mjs';
import { VIEWPORTS } from './screen/grid.mjs';

const label = process.argv[2];
if (!['before', 'after'].includes(label)) { console.error('usage: node qa/927-capture.mjs before|after'); process.exit(64); }

const root = path.resolve('public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(root, p);
    if (!f.startsWith(root)) throw new Error('outside');
    const body = await readFile(f);
    const type = TYPES[path.extname(f)] ?? 'application/octet-stream';
    // PMTiles reads the archives by byte range: a plain 200 makes it refuse the tile.
    const range = req.headers.range && /bytes=(\d+)-(\d*)/.exec(req.headers.range);
    const headers = { 'accept-ranges': 'bytes', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range,content-length,etag' };
    if (range) {
      const start = +range[1];
      const end = range[2] ? Math.min(+range[2], body.length - 1) : body.length - 1;
      const part = body.subarray(start, end + 1);
      res.writeHead(206, { ...headers, 'content-type': type, 'content-length': part.length, 'content-range': `bytes ${start}-${end}/${body.length}` });
      res.end(req.method === 'HEAD' ? undefined : part);
    } else {
      res.writeHead(200, { ...headers, 'content-type': type, 'content-length': body.length });
      res.end(req.method === 'HEAD' ? undefined : body);
    }
  } catch {
    res.writeHead(404); res.end('not found');
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}`;

// The three pinned groups from issue #927, at their drawing's zoom.
const PLACES = [
  { id: 'd1-39.74577,-104.99811', lat: 39.74577, lon: -104.99811, zoom: 10.9 },
  { id: 'd1.5-39.74556,-105.00538', lat: 39.74556, lon: -105.00538, zoom: 11.9 },
  { id: 'd1.5-39.75991,-104.99811', lat: 39.75991, lon: -104.99811, zoom: 11.9 },
];
const vp = VIEWPORTS.phone;
const browser = await chromium.launch();
const out = `qa/927-captures/${label}`;
await mkdir(out, { recursive: true });
for (const theme of ['light', 'dark']) {
  for (const { id, lat, lon, zoom } of PLACES) {
    const context = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.dpr, colorScheme: theme, serviceWorkers: 'block' });
    const page = await context.newPage();
    await stubAnalytics(page);
    await page.goto(`${url}/?theme=${theme}#${zoom}/${lat}/${lon}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000 });
    await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 });
    await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
    const n = await assertTransitRendered(page, { label: `${id} ${theme}` });
    await page.screenshot({ path: `${out}/${id}-${theme}.png` });
    console.log(`${id} ${theme}: ${n} transit features`);
    await context.close();
  }
}
await browser.close();
server.close();
