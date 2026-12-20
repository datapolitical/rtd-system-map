// Issue #1003: phone captures at the six bus-direction places, light and dark,
// 390x844 CSS px (DPR 3), on the rendered map with the real built data.
// Serves public/ itself (byte ranges for PMTiles), uses qa/screen's own camera
// move and asserts transit features actually drew before each picture.
//
//   node qa/1003-capture.mjs before|after
import http from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { launch } from './screen/capture.mjs';
import { goTo } from './screen/inpage.mjs';
import { bands, bandAt } from './screen/grid.mjs';
import { countTransitFeatures } from './lib/transit-guard.mjs';
import { stubAnalytics } from './lib/analytics.mjs';

const label = process.argv[2];
if (!['before', 'after'].includes(label)) { console.error('usage: node qa/1003-capture.mjs before|after'); process.exit(64); }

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

// The six places in issue #1003, at the zoom their drawing is judged at.
const PLACES = [
  { id: 'new-broomfield-1.5-39.93665,-105.12690', lat: 39.93665, lon: -105.12690, zoom: 11.9, drawing: '1.5' },
  { id: 'new-broomfield-1-39.93029,-105.13481', lat: 39.93029, lon: -105.13481, zoom: 10.9, drawing: '1' },
  { id: 'new-commerce-1-39.78819,-104.94291', lat: 39.78819, lon: -104.94291, zoom: 10.9, drawing: '1' },
  { id: 'downtown-1-39.74577,-104.99811', lat: 39.74577, lon: -104.99811, zoom: 10.9, drawing: '1' },
  { id: 'downtown-1.5-39.75991,-104.99811', lat: 39.75991, lon: -104.99811, zoom: 11.9, drawing: '1.5' },
  { id: 'downtown-1.5-39.74556,-105.00538', lat: 39.74556, lon: -105.00538, zoom: 11.9, drawing: '1.5' },
];
const out = `qa/1003-captures/${label}`;
await mkdir(out, { recursive: true });
const browser = await launch('chromium', { software: true });
const manifest = [];
for (const theme of ['light', 'dark']) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, colorScheme: theme, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await stubAnalytics(page);
    await page.goto(`${url}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000 });
    await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 });
    await page.waitForFunction(() => window.sheetsAll, null, { timeout: 120_000 });
    await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
    const zooms = await page.evaluate(() => ({ ...window.sheetsZooms, max: window.sheetsMap.getMaxZoom(), min: window.sheetsMap.getMinZoom() }));
    const bs = bands(zooms, zooms.max);
    for (const { id, lat, lon, zoom, drawing } of PLACES) {
      const band = bandAt(bs, zoom);
      if (!band || String(band.id) !== drawing) throw new Error(`${id}: zoom ${zoom} is drawing ${band?.id}, wanted ${drawing}`);
      const actual = await page.evaluate(goTo, { zoom, lat, lon, expectId: band.id });
      let n = await page.evaluate(countTransitFeatures);
      for (let tries = 0; n < 1 && tries < 10; tries++) {
        await page.evaluate(() => { window.sheetsMap.triggerRepaint(); });
        await page.waitForTimeout(1000);
        n = await page.evaluate(countTransitFeatures);
      }
      const now = await page.evaluate(() => { const m = window.sheetsMap, c = m.getCenter(); return { zoom: m.getZoom(), lat: c.lat, lon: c.lng }; });
      if (Math.abs(now.zoom - zoom) > 0.02 || Math.abs(now.lat - lat) > 1e-3 || Math.abs(now.lon - lon) > 1e-3) throw new Error(`${id} ${theme}: camera did not arrive: ${JSON.stringify(now)}`);
      if (n < 1) throw new Error(`${id} ${theme}: no transit drew (${n}) at ${JSON.stringify(now)}`);
      const file = `${id}-${theme}.png`;
      await page.screenshot({ path: `${out}/${file}` });
      manifest.push({ id, theme, drawing, zoom, lat, lon, wantZoom: zoom, camera: actual, transitFeats: n, errors: [...errors], file });
      console.log(`${id} ${theme}: z${now.zoom.toFixed(2)} ${now.lat.toFixed(5)},${now.lon.toFixed(5)} transit=${n}`);
    }
  } finally {
    await context.close();
  }
}
await browser.close();
server.close();
await writeFile(`${out}/manifest.json`, JSON.stringify(manifest, null, 2) + '\n');
