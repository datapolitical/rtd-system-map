// Evidence for the #998 decision brief, from this build's data and a real Chromium:
// - fetches the page as a link-preview bot (no JavaScript) with and without a query share,
//   saving the head a bot would read;
// - takes a map picture for one station and one route view, as a per-view og:image would;
// - draws a mock unfurl card for each from those pictures and the prototype's preview text.
//
//   node qa/998-share-links/capture.mjs
//
// It serves public/ itself on a free port (range requests answered for PMTiles, as
// scripts/poster-build.mjs does) and writes into this folder. Nothing in public/ is edited.
import { createServer } from 'node:http';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { chromiumArgs } from '../../scripts/lib/browser-args.mjs';
import { previewOf, shareOf, withPreview } from './preview.mjs';

const ROOT = fileURLToPath(new URL('../../public/', import.meta.url));
const HERE = fileURLToPath(new URL('./', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.geojson': 'application/geo+json', '.css': 'text/css', '.pbf': 'application/x-protobuf',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
  '.pmtiles': 'application/octet-stream',
};
const read = async (name) => JSON.parse(await readFile(join(ROOT, 'data', name), 'utf8'));
const directory = await read('directory.json');

// The demo edge: the built page, with the preview tags swapped only when the query names a view.
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    let path = normalize(decodeURIComponent(url.pathname));
    if (path.includes('..')) throw new Error('outside');
    if (path.endsWith('/')) path += 'index.html';
    const file = join(ROOT, path);
    if (!(await stat(file)).isFile()) throw new Error('not a file');
    let bytes = await readFile(file);
    if (extname(file) === '.html') {
      let html = bytes.toString('utf8').replace(/<div id="poster"[^>]*>/, '<div id="poster">');
      const preview = previewOf(shareOf(url), directory);
      // The address a bot is told is the site's, never this demo server's.
      if (preview) html = withPreview(html, preview, url.pathname + url.search);
      bytes = Buffer.from(html);
    }
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
    if (range) {
      const from = Number(range[1]);
      const to = Math.min(bytes.length - 1, range[2] ? Number(range[2]) : bytes.length - 1);
      if (from > to) return res.writeHead(416, { 'content-range': `bytes */${bytes.length}` }).end();
      return res.writeHead(206, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        'content-length': to - from + 1,
        'content-range': `bytes ${from}-${to}/${bytes.length}`,
        'accept-ranges': 'bytes',
      }).end(bytes.subarray(from, to + 1));
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': bytes.length });
    res.end(bytes);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const origin = `http://127.0.0.1:${server.address().port}`;

const BOT = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';
const botHead = async (path) => {
  const response = await fetch(new URL(path, origin), { headers: { 'user-agent': BOT } });
  const html = await response.text();
  const head = /<head>([\s\S]*?)<\/head>/.exec(html)?.[1] ?? '';
  const meta = [...head.matchAll(/<(?:title|meta)[^>]*>[^<]*(?:<\/title>)?/g)].map((m) => m[0])
    .filter((t) => /<title|og:|twitter:|name="description"|theme-color/.test(t));
  return { path, status: response.status, contentType: response.headers.get('content-type'), meta };
};
const stationShare = '/?station=Union%20Station';
const routeShare = '/?route=15L&mode=bus';
const fragmentShares = ['/#15/39.75360/-105.00067', '/#14/39.74000/-104.93000/bus/15L'];
const bots = [];
for (const path of ['/', ...fragmentShares, stationShare, routeShare]) bots.push(await botHead(path));

const browser = await chromium.launch({ args: chromiumArgs() });
const timings = {};
try {
  const page = await browser.newPage({ viewport: { width: 600, height: 315 }, deviceScaleFactor: 2, colorScheme: 'dark' });
  const hide = 'body > :not(main):not(#map):not(.maplibregl-map), main > :not(#map):not(.maplibregl-map) { visibility: hidden !important } .maplibregl-control-container { display: none !important }';
  const shots = {
    station: '#15/39.75360/-105.00067',
    route: '#13/39.74000/-104.93000/bus/15L',
  };
  for (const [name, view] of Object.entries(shots)) {
    const start = Date.now();
    await page.goto(`${origin}/${view}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page.waitForFunction(() => window.sheetsReady && window.sheetsMap?.loaded(), null, { timeout: 60_000 });
    await page.addStyleTag({ content: hide });
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(HERE, `map-${name}.png`) });
    timings[name] = Date.now() - start;
  }

  // The mock unfurl: the view's picture, its title, description and address, as a chat app
  // would stack them. A mock for judging the words and the picture, not a claim about any app.
  for (const [name, share] of Object.entries({ station: stationShare, route: routeShare })) {
    const preview = previewOf(shareOf(share), directory);
    const picture = (await readFile(join(HERE, `map-${name}.png`))).toString('base64');
    const card = `<!doctype html><meta charset="utf-8"><style>
      html,body{margin:0;width:1200px;height:630px;background:#fff;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
      .card{width:1200px;height:630px;background:#fff;overflow:hidden}
      .pic{width:1200px;height:420px;object-fit:cover;display:block}
      .text{padding:18px 28px 0}
      .where{font-size:15px;letter-spacing:.06em;text-transform:uppercase;color:#6b675f}
      .title{font-size:32px;font-weight:650;color:#1c1c1c;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .desc{font-size:22px;line-height:1.3;color:#55514a;margin-top:6px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
    </style><div class="card"><img class="pic" src="data:image/png;base64,${picture}">
      <div class="text"><div class="where">map.chrisfnicholson.com</div>
      <div class="title">${preview.title.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</div>
      <div class="desc">${preview.description.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</div></div></div>`;
    await page.setViewportSize({ width: 1200, height: 630 });
    await page.setContent(card);
    await page.screenshot({ path: join(HERE, `card-${name}.png`) });
  }
} finally {
  await browser.close();
  server.close();
}

const summary = {
  origin: 'a local server on this machine',
  bot: BOT,
  bots,
  timings,
  sizes: Object.fromEntries(await Promise.all(['map-station.png', 'map-route.png', 'card-station.png', 'card-route.png']
    .map(async (name) => [name, (await stat(join(HERE, name))).size]))),
};
await writeFile(join(HERE, 'captures.json'), `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify({ timings, sizes: summary.sizes }, null, 2));
