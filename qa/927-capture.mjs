// Temporary capture for #927: phone viewport, light and dark, at the three pinned places.
// Serves public/ itself, then uses the screen checks' own page setup and camera move.
// Run after a full build:sheets.
//   node qa/927-capture.mjs before|after
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { launch, openPage } from './screen/capture.mjs';
import { goTo } from './screen/inpage.mjs';
import { bands, bandAt } from './screen/grid.mjs';
import { countTransitFeatures } from './lib/transit-guard.mjs';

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
const out = `qa/927-captures/${label}`;
await mkdir(out, { recursive: true });
const browser = await launch('chromium', { software: true });
for (const theme of ['light', 'dark']) {
  const session = await openPage(browser, { url, theme, viewport: 'phone' });
  await session.page.waitForFunction(() => window.sheetsAll, null, { timeout: 120_000 });
  const bs = bands(session.zooms, session.zooms.max);
  for (const { id, lat, lon, zoom } of PLACES) {
    const band = bandAt(bs, zoom);
    const actual = await session.page.evaluate(goTo, { zoom, lat, lon, expectId: band?.id ?? null });
    console.log(`${id} ${theme} at ${JSON.stringify(actual)}`);
    let n = await session.page.evaluate(countTransitFeatures);
    for (let tries = 0; n < 1 && tries < 10; tries++) {
      await session.page.evaluate(() => { window.sheetsMap.triggerRepaint(); });
      await session.page.waitForTimeout(1000);
      n = await session.page.evaluate(countTransitFeatures);
    }
    const diag = await session.page.evaluate(() => {
      const m = window.sheetsMap;
      const st = m.getStyle();
      const bySrc = {};
      for (const l of st.layers ?? []) if (l.source) (bySrc[String(l.source)] ??= []).push(l.id);
      const counts = {};
      for (const [src, ids] of Object.entries(bySrc)) { let k = 0; for (const id of ids) { try { k += m.queryRenderedFeatures({ layers: [id] }).length; } catch { /* not drawn */ } } counts[src] = k; }
      return { zoom: m.getZoom(), center: m.getCenter(), sources: Object.keys(st.sources ?? {}), counts };
    });
    console.log(`diag ${id} ${theme}: ${JSON.stringify(diag)}`);
    if (n < 1) throw new Error(`${id} ${theme}: no transit drew (${n}) at ${JSON.stringify(diag.center)} z${diag.zoom}`);
    await session.page.screenshot({ path: `${out}/${id}-${theme}.png` });
    console.log(`${id} ${theme}: ${n} transit features`);
  }
  await session.context.close();
}
await browser.close();
server.close();
