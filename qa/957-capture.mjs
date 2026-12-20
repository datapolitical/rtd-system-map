// Temporary capture for #957: phone viewport (390x844), light and dark, at
// zooms 13-16 around the three places the issue pins, for a before or after
// build. Each shot is taken only once transit is actually drawn (the screen
// checks' own guard), so a blank frame can never pass as evidence.
// Serves public/ itself, then uses the screen checks' own page setup and camera move.
//   node qa/957-capture.mjs before|after
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { launch } from './screen/capture.mjs';
import { goTo } from './screen/inpage.mjs';
import { bands, bandAt } from './screen/grid.mjs';
import { assertTransitRendered, countTransitFeatures } from './lib/transit-guard.mjs';
import { stubAnalytics } from './lib/analytics.mjs';
import { prepareStamp } from '../scripts/lib/page-stamp.mjs';

const label = process.argv[2];
if (!['before', 'after'].includes(label)) { console.error('usage: node qa/957-capture.mjs before|after'); process.exit(64); }

const root = path.resolve('public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const archives = JSON.parse(await readFile(path.join(root, 'tiles/archives.json'), 'utf8')).archives;
const server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(root, p);
    if (!f.startsWith(root)) throw new Error('outside');
    let body = await readFile(f);
    if (path.extname(f) === '.html') body = Buffer.from(prepareStamp(body.toString('utf8'), archives, { label: '957-capture' }).html);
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

// The three off-street rows in issue #957, at their worst vertex.
const PLACES = [
  { id: '169L', lat: 39.83580, lon: -104.77033 },
  { id: 'NB', lat: 39.93788, lon: -105.58384 },
  { id: '52', lat: 39.76178, lon: -105.00528 },
];
// The range the issue is judged over: the district pass's zooms and the phone's close view.
const ZOOMS = [13, 14, 15, 16];
const out = `qa/957-captures/${label}`;
await mkdir(out, { recursive: true });
const browser = await launch('chromium', { software: true });
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: theme, serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await stubAnalytics(page);
    await page.goto(`${url}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000 });
    await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 });
    await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
    const zooms = await page.evaluate(() => ({ ...window.sheetsZooms, max: window.sheetsMap.getMaxZoom(), min: window.sheetsMap.getMinZoom() }));
    const bs = bands(zooms, zooms.max);
    for (const zoom of ZOOMS) {
      const target = Math.min(zoom, zooms.max);
      const band = bandAt(bs, target);
      for (const { id, lat, lon } of PLACES) {
        const actual = await page.evaluate(goTo, { zoom: target, lat, lon, expectId: band?.id ?? null });
        let n = await page.evaluate(countTransitFeatures);
        for (let tries = 0; n < 1 && tries < 10; tries++) {
          await page.evaluate(() => { window.sheetsMap.triggerRepaint(); });
          await page.waitForTimeout(1000);
          n = await page.evaluate(countTransitFeatures);
        }
        const rendered = await assertTransitRendered(page, { label: `${id} z${zoom} ${theme} ${label}` });
        await page.screenshot({ path: `${out}/${id}-z${zoom}-${theme}.png` });
        console.log(`${id} z${zoom} ${theme}: ${rendered} transit features at z${actual.zoom.toFixed(2)} ${actual.lat.toFixed(5)},${actual.lon.toFixed(5)}`);
      }
    }
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}
