// Capture for #978: the theme switch in both directions, with transit actually drawn.
// Serves public/ itself (byte ranges for the PMTiles archives), then for each switch:
// a settled picture, a burst of frames right after the tap, and a settled picture again.
// Every saved picture passes the transit guard, and each burst frame is pixel-diffed
// against the settled one so a mixed-theme flash would show as a large changed area.
//   node qa/978-theme-switch/capture.mjs [out-dir]
import http from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { launch, openPage } from '../screen/capture.mjs';
import { goTo } from '../screen/inpage.mjs';
import { bands, bandAt } from '../screen/grid.mjs';
import { countTransitFeatures, captureWhere } from '../lib/transit-guard.mjs';

const out = process.argv[2] ?? 'qa/978-theme-switch';
const root = path.resolve('public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.pmtiles': 'application/octet-stream' };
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
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}`;
const VIEW = { lat: 39.747, lon: -104.993, zoom: 14 };
const frames = [];
const results = [];
await mkdir(out, { recursive: true });

/** Compare two PNG buffers in the page: changed pixels (channel delta > 2) and the max delta. */
async function diff(page, a, b) {
  return page.evaluate(async ([ab, bb]) => {
    const load = async (b64) => createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
    const [ia, ib] = await Promise.all([load(ab), load(bb)]);
    const w = Math.min(ia.width, ib.width), h = Math.min(ia.height, ib.height);
    const c = new OffscreenCanvas(w, h), x = c.getContext('2d');
    x.drawImage(ia, 0, 0); const da = x.getImageData(0, 0, w, h).data;
    x.clearRect(0, 0, w, h); x.drawImage(ib, 0, 0); const db = x.getImageData(0, 0, w, h).data;
    let changed = 0, max = 0;
    for (let i = 0; i < da.length; i += 4) {
      const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]));
      if (d > 2) changed++;
      if (d > max) max = d;
    }
    return { changed, max, total: w * h };
  }, [a.toString('base64'), b.toString('base64')]);
}

/** Mean RGB of a 60x60 map patch (top-left, under the header), to read the theme a frame is in. */
async function patch(page, buf) {
  return page.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
    const c = new OffscreenCanvas(img.width, img.height), x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    const d = x.getImageData(10, 380, 60, 60).data;
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4;
    return [r / n, g / n, b / n].map((v) => Math.round(v));
  }, buf.toString('base64'));
}

const browser = await launch('chromium', { software: true });
const session = await openPage(browser, { url, theme: 'light', viewport: 'phone' });
const page = session.page;
await page.waitForFunction(() => window.sheetsAll, null, { timeout: 120_000 });
const bs = bands(session.zooms, session.zooms.max);
await page.evaluate(goTo, { ...VIEW, expectId: bandAt(bs, VIEW.zoom)?.id ?? null });
await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.areTilesLoaded(); }, null, { timeout: 120_000 });

async function shot(name, label) {
  let n = await page.evaluate(countTransitFeatures);
  for (let tries = 0; n < 1 && tries < 10; tries++) { await page.evaluate(() => { window.sheetsMap.triggerRepaint(); }); await page.waitForTimeout(1000); n = await page.evaluate(countTransitFeatures); }
  if (n < 1) throw new Error(`${label}: no transit drew at ${await page.evaluate(captureWhere)}`);
  const buf = await page.screenshot();
  await writeFile(path.join(out, name), buf);
  const p = await patch(page, buf);
  results.push({ name, label, transit: n, patch: p });
  console.log(`${name}: ${n} transit features, patch ${p.join(',')}`);
  return buf;
}

const light = await shot('after-switch-light.png', 'light settled');
const toggle = page.locator('#theme-toggle');
await toggle.click();
const burst = [];
for (let k = 0; k < 6; k++) { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); burst.push(await page.screenshot()); }
await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.areTilesLoaded() && document.documentElement.dataset.theme === 'dark'; }, null, { timeout: 120_000 });
await page.waitForTimeout(1500);
const dark = await shot('after-switch-dark.png', 'dark settled');
const toDark = [];
for (const [k, b] of burst.entries()) { const d = await diff(page, b, dark); toDark.push({ frame: k, ...d, patch: await patch(page, b) }); }
await toggle.click();
const burst2 = [];
for (let k = 0; k < 6; k++) { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); burst2.push(await page.screenshot()); }
await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.areTilesLoaded() && document.documentElement.dataset.theme === 'light'; }, null, { timeout: 120_000 });
await page.waitForTimeout(1500);
const back = await shot('after-switch-back-light.png', 'light again settled');
const toLight = [];
for (const [k, b] of burst2.entries()) { const d = await diff(page, b, back); toLight.push({ frame: k, ...d, patch: await patch(page, b) }); }
const report = { at: new Date().toISOString(), view: VIEW, lightVsBack: await diff(page, light, back), toDark, toLight, results };
await writeFile(path.join(out, 'capture.json'), JSON.stringify(report, null, 1));
console.log('toDark', JSON.stringify(toDark.map(({ frame, changed, max, total, patch }) => ({ frame, changed, max, total, patch }))));
console.log('toLight', JSON.stringify(toLight.map(({ frame, changed, max, total, patch }) => ({ frame, changed, max, total, patch }))));
console.log('light vs back', JSON.stringify(report.lightVsBack));
await session.context.close();
await browser.close();
server.close();
