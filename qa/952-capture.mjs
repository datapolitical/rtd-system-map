// #952: the downtown hub at z13-z16, light and dark, before (the live site) and after
// (this checkout). Serves public/ itself unless --url names a site, then uses the screen
// checks' own page setup and camera move, and asserts transit actually drew.
//   node qa/952-capture.mjs after            (this build)
//   node qa/952-capture.mjs before --url https://<live site>
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { launch, openPage } from './screen/capture.mjs';
import { goTo } from './screen/inpage.mjs';
import { bands, bandAt } from './screen/grid.mjs';
import { countTransitFeatures } from './lib/transit-guard.mjs';

const args = process.argv.slice(2);
const label = args.find((a) => !a.startsWith('--'));
if (!['before', 'after'].includes(label)) { console.error('usage: node qa/952-capture.mjs before|after [--url URL]'); process.exit(64); }
const given = args.includes('--url') ? args[args.indexOf('--url') + 1] : null;

let server = null;
let url = given;
if (!url) {
  const root = path.resolve('public');
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
  server = http.createServer(async (req, res) => {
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
  url = `http://127.0.0.1:${server.address().port}`;
}

// The hub camera, at each drawing the brief names.
const PLACES = [13, 14, 15, 16].map((zoom) => ({ id: `hub-z${zoom}`, lat: 39.754289, lon: -105.001789, zoom }));
const out = `qa/952-route-lists/${label}`;
await mkdir(out, { recursive: true });
const browser = await launch('chromium', { software: true });
try {
  for (const theme of ['light', 'dark']) {
    const session = await openPage(browser, { url, theme, viewport: 'phone' });
    await session.page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000 });
    const bs = bands(session.zooms, session.zooms.max);
    for (const { id, lat, lon, zoom } of PLACES) {
      const band = bandAt(bs, zoom);
      const actual = await session.page.evaluate(goTo, { zoom, lat, lon, expectId: band?.id ?? null });
      let n = await session.page.evaluate(countTransitFeatures);
      for (let tries = 0; n < 1 && tries < 10; tries++) {
        await session.page.evaluate(() => { window.sheetsMap.triggerRepaint(); });
        await session.page.waitForTimeout(1000);
        n = await session.page.evaluate(countTransitFeatures);
      }
      if (n < 1) throw new Error(`${id} ${theme}: no transit drew at ${JSON.stringify(actual)}`);
      await session.page.screenshot({ path: `${out}/${id}-${theme}.png` });
      console.log(`${id} ${theme}: ${n} transit features at ${JSON.stringify(actual)}`);
    }
    await session.context.close();
  }
} finally {
  await browser.close();
  server?.close();
}
