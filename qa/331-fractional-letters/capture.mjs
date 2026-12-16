// #331 fractional-zoom line letters: captures at z11.5/z12.5, light+dark,
// plus each rendered line letter's screen position and properties.
// Serves public/ on an ephemeral port. Usage: node qa/331-fractional-letters/capture.mjs [base-url]
import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const OUT = 'qa/331-fractional-letters/captures';
const PREFIX = process.argv[3] ?? ''; // e.g. 'before-'
await mkdir(OUT, { recursive: true });
let server, base = process.argv[2];
if (!base) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/json', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.png': 'image/png', '.svg': 'image/svg+xml', '.pbf': 'application/octet-stream', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json' };
  server = createServer(async (req, res) => {
    try {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.endsWith('/')) p += 'index.html';
      const file = join('public', normalize(p).replace(/^(\.\.[\\/])+/g, ''));
      try {
        const br = await readFile(`${file}.br`);
        res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'content-encoding': 'br' }); res.end(br); return;
      } catch {}
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }); res.end(body);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
}
const VIEWS = [];
for (const zoom of [10.75, 11.25, 12.75, 13.25]) VIEWS.push({ id: `z${zoom}-light`, zoom, theme: 'light' });
for (const zoom of [11, 13]) VIEWS.push({ id: `z${zoom}-dark`, zoom, theme: 'dark' });
const browser = await chromium.launch(process.platform === 'darwin' ? { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] } : { args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
const out = [];
for (const v of VIEWS) {
  const ctx = await browser.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2, colorScheme: v.theme, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('requestfailed', (r) => errors.push(`FAILED ${r.url()}`));
  await page.goto(`${base}?theme=${v.theme}#${v.zoom}/39.7458/-104.9981`, { waitUntil: 'domcontentloaded' });
  try {
    await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 120000 });
  } catch (e) {
    await page.screenshot({ path: `${OUT}/${PREFIX}${v.id}-failed.png` }).catch(() => {});
    await writeFile(`${OUT}/${PREFIX}${v.id}-failed.json`, JSON.stringify({ errors, state: await page.evaluate(() => ({ ready: window.sheetsReady, all: window.sheetsAll, hasMap: !!window.sheetsMap, title: document.title })).catch(() => null) }, null, 2));
    throw e;
  }
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.areTilesLoaded(); }, null, { timeout: 120000 });
  await page.waitForTimeout(2000);
  const info = await page.evaluate(() => {
    const m = window.sheetsMap;
    const layers = m.getStyle().layers.map((l) => l.id).filter((id) => /^letter-\d/.test(id) || /^letter-chip-\d/.test(id));
    const counts = {};
    for (const id of m.getStyle().layers.map((l) => l.id).filter((id) => /^(bus-number|bus-stack|picked-number|picked-stack|name)-?\d/.test(id) || /^(bus-number|bus-stack)-homeless-\d/.test(id))) { try { counts[id] = m.queryRenderedFeatures({ layers: [id] }).length; } catch {} }
    const letters = [];
    for (const id of layers) { try { for (const f of m.queryRenderedFeatures({ layers: [id] })) {
      const c = f.geometry.type === 'Point' ? m.project(f.geometry.coordinates) : null;
      letters.push({ layer: id, route: f.properties.route, small: f.properties.small, held: f.properties.held, px: f.properties.px, em: f.properties.em, square: f.properties.square, x: c && Math.round(c.x), y: c && Math.round(c.y), lonlat: f.geometry.coordinates });
    } } catch {} }
    return { zoom: m.getZoom(), centre: m.getCenter(), letters, counts };
  });
  if (!info.letters.length) throw new Error(`${v.id}: no line letters rendered transit gate`);
  await page.screenshot({ path: `${OUT}/${PREFIX}${v.id}.png` });
  out.push({ ...v, errors, ...info });
  console.log(v.id, 'letters', info.letters.length, 'counts', JSON.stringify(info.counts));
  await ctx.close();
}
await writeFile(`${OUT}/${PREFIX}info.json`, JSON.stringify(out, null, 2));
await browser.close(); server?.close();
console.log('done', out.length);
