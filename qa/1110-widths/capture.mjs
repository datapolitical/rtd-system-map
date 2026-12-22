// Capture the map at desktop and tablet widths (#1110): the opening view,
// the whole district, the Key panel and the search list, light and dark.
// Serves public/ itself (byte ranges for PMTiles, the build's stamp), waits
// for the drawing and its tiles, and writes one PNG per view, width and theme,
// plus manifest.json. Real RTD data only: public/data must be the built data.
//
//   node qa/1110-widths/capture.mjs [outDir]
//
// Defaults: 1920x1080, 1280x800, 1024x768, 820x1180 and 390x844 (a phone, as a
// control); opening in both themes at every width, and the other views (whole
// district, Key, search list, a station card) in light at the four desktop and
// tablet widths (dark changes ink, not layout, and its opening is captured at
// every width).
import http from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { launch } from '../screen/capture.mjs';
import { stubAnalytics } from '../lib/analytics.mjs';
import { assertTransitRendered } from '../lib/transit-guard.mjs';
import { prepareStamp } from '../../scripts/lib/page-stamp.mjs';

const out = process.argv[2] ?? 'qa/1110-widths/captures';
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
    if (path.extname(f) === '.html') body = Buffer.from(prepareStamp(body.toString('utf8'), archives, { label: '1110-capture' }).html);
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

const WIDTHS = [
  { name: '1920x1080', width: 1920, height: 1080, dpr: 1, wide: true },
  { name: '1280x800', width: 1280, height: 800, dpr: 1, wide: true },
  { name: '1024x768', width: 1024, height: 768, dpr: 1, wide: true },
  { name: '820x1180', width: 820, height: 1180, dpr: 1, wide: true },
  { name: '390x844', width: 390, height: 844, dpr: 2, wide: false },
];
const VIEWS = ['opening', 'whole', 'whole-key', 'key', 'search', 'card'];

await mkdir(out, { recursive: true });
const manifest = { url: 'local public/', at: new Date().toISOString(), shots: [] };

// The chrome's boxes and any overlap between them, as the page lays them out:
// what a width is judged on besides the picture.
const measure = (page) => page.evaluate(() => {
  const SEL = ['#finder .bar', '#mode-control', '#steps', '#locate-wrap', '#theme-toggle', '#key-toggle', '#key-panel', '#card', '#credit'];
  const boxes = {};
  for (const s of SEL) {
    const el = document.querySelector(s);
    if (!el || el.hidden) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    boxes[s] = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  }
  const entries = Object.entries(boxes);
  const overlaps = [];
  for (let i = 0; i < entries.length; i++) for (let j = i + 1; j < entries.length; j++) {
    const [a, ra] = entries[i], [b, rb] = entries[j];
    const w = Math.min(ra.x + ra.w, rb.x + rb.w) - Math.max(ra.x, rb.x);
    const h = Math.min(ra.y + ra.h, rb.y + rb.h) - Math.max(ra.y, rb.y);
    if (w > 0 && h > 0) overlaps.push(`${a} x ${b} (${w}x${h}px)`);
  }
  const past = entries.filter(([, r]) => r.x < 0 || r.y < 0 || r.x + r.w > innerWidth || r.y + r.h > innerHeight).map(([s]) => s);
  return { zoom: +window.sheetsMap.getZoom().toFixed(2), boxes, overlaps, past };
});
const browser = await launch('chromium', { software: true });
try {
  for (const vp of WIDTHS) {
    for (const theme of ['light', 'dark']) {
      for (const view of VIEWS) {
        // Opening at every width and theme; the rest in light at desktop and tablet widths.
        if (view !== 'opening' && (theme !== 'light' || !vp.wide)) continue;
        const context = await browser.newContext({
          viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dpr, colorScheme: theme, serviceWorkers: 'block',
        });
        const page = await context.newPage();
        await stubAnalytics(page);
        await page.goto(`${url}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000 });
        await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 });
        await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
        if (view === 'whole') {
          await page.click('#whole');
          await page.waitForFunction(() => !window.sheetsMap.isMoving(), null, { timeout: 30_000 });
        } else if (view === 'whole-key') {
          await page.click('#key-toggle');
          await page.waitForSelector('#key-panel:not([hidden])');
          await page.click('#whole');
          await page.waitForFunction(() => !window.sheetsMap.isMoving(), null, { timeout: 30_000 });
        } else if (view === 'key') {
          await page.click('#key-toggle');
          await page.waitForSelector('#key-panel:not([hidden])');
        } else if (view === 'search') {
          await page.click('#search');
          await page.fill('#search', 'union');
          await page.waitForSelector('#finder .pop:not([hidden]) .opt', { timeout: 30_000 });
        } else if (view === 'card') {
          await page.click('#search');
          await page.fill('#search', 'union station');
          await page.waitForSelector('#finder .pop:not([hidden]) .opt', { timeout: 30_000 });
          await page.click('#finder .pop .opt');
          await page.waitForSelector('#card:not([hidden])');
          await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.areTilesLoaded(); }, null, { timeout: 60_000 });
        }
        await page.waitForTimeout(600);
        await assertTransitRendered(page, { label: `${vp.name} ${theme} ${view}` });
        const file = `${vp.name}-${view}-${theme}.png`;
        await page.screenshot({ path: path.join(out, file) });
        const m = await measure(page);
        manifest.shots.push({ width: vp.width, height: vp.height, theme, view, zoom: m.zoom, boxes: m.boxes, overlaps: m.overlaps, file });
        console.log(`${file} (z${m.zoom})${m.overlaps.length ? ` overlaps: ${m.overlaps.join(", ")}` : ""}${m.past.length ? ` past the screen: ${m.past.join(", ")}` : ""}`);
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
  server.close();
}
await writeFile(path.join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`wrote ${manifest.shots.length} shots to ${out}`);
